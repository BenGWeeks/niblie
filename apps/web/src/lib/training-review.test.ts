import { expect, test } from "bun:test";
import { resolve } from "node:path";
import { createClient } from "@libsql/client";
import { and, desc, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import * as schema from "./schema";
import {
  beforeGuess,
  firstGuess,
  pendingGuess,
  reviewFields,
  unchangedLabels,
} from "./training-review";
import { trainingQueue, reviewEvidence } from "./training-queue";
import type { IdentityRecognition, Recording } from "./types";

const { recordings } = schema;
const recognition: IdentityRecognition = {
  model: "fixture",
  status: "matched",
  referenceVersion: "v1",
  referenceCount: 2,
  maxVisibleAnimals: 1,
  reason: "test",
  matches: [
    { petId: "a", similarity: 0.8, margin: 0.1, support: 2, frames: 2 },
  ],
};
const now = new Date("2026-01-01T00:00:00Z");
const row = (id: string, home = "one") => ({
  id,
  deviceId: home,
  householdId: home,
  startedAt: now,
  durationSeconds: 20,
  source: "animal-camera",
  filename: "private.mp4",
  recognition,
});
async function fixture() {
  const client = createClient({ url: "file::memory:" });
  const db = drizzle(client, { schema });
  await migrate(db, {
    migrationsFolder: resolve(import.meta.dir, "../../drizzle"),
  });
  for (const id of ["one", "two"]) {
    await db
      .insert(schema.organization)
      .values({ id, name: id, slug: id, createdAt: now });
    await db.insert(schema.devices).values({
      id,
      householdId: id,
      kind: "camera",
      name: id,
      createdAt: now,
    });
  }
  return { client, db };
}

import { reserve } from "./reserve";
import { shuffled } from "./reviewer-session";
import { visitFilter } from "./review-visits";
test("visit filtering happens before the page limit and never crosses households", async () => {
  const { db, client } = await fixture();
  try {
    const candidate = {
      ...recognition,
      matches: [
        {
          ...recognition.matches[0],
          preview: {
            frame: 1,
            phase: "middle" as const,
            detectionScore: 0.9,
            box: [0, 0, 100, 120],
          },
        },
      ],
    };
    await db.insert(recordings).values([
      { ...row("a"), recognition: candidate },
      { ...row("b"), recognition: candidate },
      { ...row("c", "two"), recognition: candidate },
    ]);
    const filter = await visitFilter(db, "one");
    expect(
      (await db.select().from(recordings).where(and(filter, pendingGuess)))
        .map((x) => x.id)
        .sort(),
    ).toEqual(["b", "c"]);
    expect(await db.select().from(recordings)).toHaveLength(3);
  } finally {
    client.close();
  }
});
test("same time claims have one winner and an abandoned card expires", async () => {
  const { db, client } = await fixture();
  try {
    await db.insert(recordings).values(row("card"));
    const claims = await Promise.all(
      ["Ben", "Jo"].map((user) => reserve(db, "card", user, 1000)),
    );
    expect(claims.filter(Boolean)).toHaveLength(1);
    const [winner, other] = claims[0] ? ["Ben", "Jo"] : ["Jo", "Ben"];
    expect(await reserve(db, "card", winner, 60000)).toBe(true);
    expect(await reserve(db, "card", other, 149999)).toBe(false);
    expect(await reserve(db, "card", other, 150000)).toBe(true);
  } finally {
    client.close();
  }
});
test("shuffle varies across sessions and removal preserves the rest", () => {
  const page = Array.from({ length: 100 }, (_, i) => ({ id: String(i) }));
  const a = shuffled(page, 1);
  const retry = a[0];
  expect(shuffled(page, 1, (item) => item === retry).at(-1)).toBe(retry);
  expect(new Set(a).size).toBe(100);
  expect(shuffled(page, 2)).not.toEqual(a);
  expect(shuffled(page.slice(1), 1)).toEqual(a.filter((i) => i.id !== "0"));
});

test("reconsidered guesses come last across pages and evidence separates identity and detection", async () => {
  const { db, client } = await fixture();
  try {
    const retry = {
      ...row("newer"),
      recognition: { ...recognition, excludedPetIds: ["b"] },
    };
    await db
      .insert(recordings)
      .values([retry, row("a"), { ...retry, id: "older" }]);
    const page = async (cursor?: {
      id: string;
      time: number;
      retry?: boolean;
    }) =>
      db
        .select({ id: recordings.id })
        .from(recordings)
        .where(and(pendingGuess, cursor ? beforeGuess(cursor) : undefined))
        .orderBy(
          desc(firstGuess),
          desc(recordings.startedAt),
          desc(recordings.id),
        );
    expect((await page()).map((x) => x.id)).toEqual(["a", "older", "newer"]);
    expect(await page({ id: "a", time: +now })).toHaveLength(2);
    expect(await page({ id: "older", time: +now, retry: true })).toEqual([
      { id: "newer" },
    ]);
    const items = [retry, row("a")].map((item) => ({
      ...item,
      startedAt: now.toISOString(),
      reviewed: false,
    })) as Recording[];
    const queued = trainingQueue(items, [], 3);
    expect(queued.shown[0].id).toBe("a");
    expect(queued.older).toContain("beforeRetry=1");
    expect(reviewEvidence(items[0])).toMatchObject({
      score: "Visual match 0.80 / 1",
      canCrop: false,
      detection: "",
      retry: true,
    });
    expect(
      reviewEvidence({ ...items[0], identityReviewedAt: now.toISOString() }),
    ).toBeUndefined();
  } finally {
    client.close();
  }
});

test("the waiting total outlives a full page, while skipped records stay available", async () => {
  const { db, client } = await fixture();
  try {
    await db.insert(recordings).values([
      ...Array.from({ length: 105 }, (_, n) => row(String(n).padStart(3, "0"))),
      row("other", "two"),
      { ...row("none"), animalReview: "none" },
      { ...row("reviewed"), identityReviewedAt: now },
      { ...row("positive"), petIds: ["cat"] },
      {
        ...row("empty"),
        recognition: { ...recognition, status: "uncertain", matches: [] },
      },
    ]);
    const page = (cursor?: { time: number; id: string }) =>
      db
        .select({ id: recordings.id, waiting: sql<number>`count(*) over ()` })
        .from(recordings)
        .where(
          and(
            eq(recordings.householdId, "one"),
            pendingGuess,
            cursor ? beforeGuess(cursor) : undefined,
          ),
        )
        .orderBy(desc(recordings.startedAt), desc(recordings.id))
        .limit(100);
    const first = await page();
    expect(first).toHaveLength(100);
    expect(first[0].waiting).toBe(105);
    const clips: Recording[] = first.map(({ id }) => ({
      ...row(id),
      startedAt: now.toISOString(),
      reviewed: false,
    }));
    const skipped = trainingQueue(
      clips,
      clips.map((c) => c.id),
      first[0].waiting,
    );
    expect(skipped.remaining).toBe(5);
    expect(skipped.shown).toEqual([]);
    const params = new URLSearchParams(skipped.older);
    const cursor = {
      time: Number(params.get("beforeTime")),
      id: params.get("beforeId")!,
    };
    await db
      .update(recordings)
      .set({ identityReviewedAt: now })
      .where(eq(recordings.id, first[0].id));
    const refreshed = await page();
    expect(refreshed).toHaveLength(100);
    expect(refreshed[0].waiting).toBe(104);
    const older = await page(cursor);
    expect(older.map((r) => r.id)).toEqual(["004", "003", "002", "001", "000"]);
    expect(older[0].waiting).toBe(5);
    expect(trainingQueue(clips, []).remaining).toBe(100);
  } finally {
    client.close();
  }
});

test("JSON formatting cannot cause false conflicts and simultaneous reviews cannot overwrite a positive", async () => {
  const { db, client } = await fixture();
  try {
    await db.insert(recordings).values(row("guess"));
    const imported = JSON.stringify(recognition, null, 2).replace(
      "0.8",
      "0.8000",
    );
    await client.execute({
      sql: "UPDATE recording SET recognition=?, pet_ids='[ ]' WHERE id='guess'",
      args: [imported],
    });
    const [snapshot] = await db.select(reviewFields).from(recordings);
    expect(snapshot.rawRecognition).toBe(imported);
    expect(snapshot.recognition).toEqual(recognition);
    const scope = and(pendingGuess, unchangedLabels(snapshot));
    const changed = await db
      .update(recordings)
      .set({
        identityReviewedAt: now,
        animalReview: "animals",
        petIds: ["a", "b"],
      })
      .where(scope)
      .returning();
    expect(changed).toHaveLength(1);
    expect(
      await db
        .update(recordings)
        .set({ recognition: null })
        .where(scope)
        .returning(),
    ).toHaveLength(0);
    const [positive] = await db.select(reviewFields).from(recordings);
    expect(positive.petIds).toEqual(["a", "b"]);
    await db.update(recordings).set({ petIds: ["a", "c"] });
    expect(
      await db
        .update(recordings)
        .set({ petIds: [] })
        .where(unchangedLabels(positive))
        .returning(),
    ).toHaveLength(0);
  } finally {
    client.close();
  }
});

import { classifyReview, needsAudit } from "./adaptive-review";
import { trainingPending } from "./training-review";
import { needsTraining, needsIdentityReview } from "./moment-activity";
test("strong single-animal matches stay correctable without training on guesses", async () => {
  const { db, client } = await fixture();
  try {
    const preview = {
      frame: 1,
      phase: "middle" as const,
      box: [0, 0, 80, 80],
      detectionScore: 0.95,
    };
    const match = {
      ...recognition.matches[0],
      similarity: 0.83,
      margin: 0.2,
      frames: 4,
      support: 3,
      preview,
    };
    const strong = {
      ...recognition,
      matches: [match],
      appearanceChecked: true,
      presenceVerified: true,
    };
    const classified = classifyReview("ab12", strong);
    expect(classified.trainingState).toBe("confident");
    const clip = {
      ...row("ab12"),
      startedAt: now.toISOString(),
      reviewed: false,
      recognition: classified,
    };
    expect(needsTraining(clip)).toBe(false);
    expect(needsIdentityReview(clip)).toBe(true);
    expect(needsAudit("0001")).toBe(true);
    expect(classifyReview("0001", strong)).toEqual(strong);
    for (const change of [
      { maxVisibleAnimals: 2 },
      { status: "uncertain" as const },
      { retryPreview: preview },
      { stillLabels: [{ petId: "a", preview }] },
      { excludedPetIds: ["b"] },
      { matches: [match, match] },
      { presenceVerified: false },
      { appearanceChecked: false },
      ...[
        { preview: { ...preview, detectionScore: 0.89 } },
        { similarity: 0.7 },
        { support: 2 },
        { frames: 3 },
        { margin: 0.1 },
        { preview: undefined },
      ].map((p) => ({ matches: [{ ...match, ...p }] })),
    ])
      expect(
        classifyReview("ab12", { ...strong, ...change }).trainingState,
      ).toBeUndefined();
    await db.insert(recordings).values([
      { ...row("ab12"), recognition: classified },
      { ...row("0001"), recognition: strong },
    ]);
    expect(
      await db.select().from(recordings).where(trainingPending),
    ).toHaveLength(1);
    expect(await db.select().from(recordings).where(pendingGuess)).toHaveLength(
      2,
    );
  } finally {
    client.close();
  }
});

import { discoveries, discoveryScope } from "./discovery";
import { reviewExpectation } from "./training-queue";
test("sample single verified animals across cameras without refilling a reviewed block", async () => {
  const { db, client } = await fixture();
  try {
    const unknown: IdentityRecognition = {
      ...recognition,
      status: "uncertain",
      matches: [],
      presenceVerified: true,
    };
    const sample = (id: string) => ({ ...row(id), recognition: unknown });
    await db.insert(schema.devices).values({
      id: "outdoor",
      householdId: "one",
      kind: "camera",
      name: "Outside",
      createdAt: now,
    });
    await db.insert(recordings).values([
      sample("a"),
      sample("b"),
      { ...sample("c"), deviceId: "outdoor" },
      { ...row("elsewhere", "two"), recognition: unknown },
      { ...sample("later"), startedAt: new Date(+now + 21600000) },
      { ...sample("old"), startedAt: new Date(+now - 8 * 86400000) },
      { ...sample("0"), recognition: { ...unknown, maxVisibleAnimals: 2 } },
      {
        ...sample("1"),
        recognition: { ...unknown, presenceVerified: false },
      },
      { ...sample("2"), recognition: { ...unknown, excludedPetIds: ["x"] } },
      row("named"),
    ]);
    const ids = await discoveries(db, "one", +now + 21600000);
    expect([...ids].sort()).toEqual(["a", "c", "later"]);
    const clips = await db.select().from(recordings).where(discoveryScope(ids));
    const clip = JSON.parse(
      JSON.stringify({ ...clips[0], identifyAnimal: true }),
    ) as Recording;
    expect(trainingQueue([clip], []).remaining).toBe(1);
    expect(trainingQueue([clip], [clip.id]).remaining).toBe(0);
    expect(reviewExpectation(clip)).toHaveProperty("expectedReview");
    expect(reviewEvidence(clip)).toBeUndefined();
    await db
      .update(recordings)
      .set({ identityReviewedAt: now, animalReview: "none" })
      .where(eq(recordings.id, "a"));
    expect([...(await discoveries(db, "one", +now + 21600000))].sort()).toEqual(
      ["c", "later"],
    );
  } finally {
    client.close();
  }
});
