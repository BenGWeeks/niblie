import { expect, test } from "bun:test";
import {
  mkdtemp,
  mkdir,
  readdir,
  rm,
  symlink,
  utimes,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import * as schema from "./schema";
import {
  beginCapture,
  pendingCaptureMarker,
} from "../../../../services/bridge/capture-files";
import {
  expireInterruptedCaptures,
  expireRecordings,
} from "./recording-retention";

test("camera expiry honours household limits, shared files and cached frames", async () => {
  const dir = await mkdtemp(join(tmpdir(), "niblie-expiry-"));
  const client = createClient({ url: "file:" + join(dir, "test.db") });
  const db = drizzle(client, { schema });
  try {
    await migrate(db, {
      migrationsFolder: resolve(import.meta.dir, "../../drizzle"),
    });
    const now = new Date();
    for (const id of ["a", "b"]) {
      await db
        .insert(schema.organization)
        .values({ id, name: id, slug: id, createdAt: now });
      await db.insert(schema.devices).values({
        id,
        householdId: id,
        name: id,
        kind: "camera",
        createdAt: now,
      });
    }
    await db
      .insert(schema.recordingSettings)
      .values({ householdId: "a", retentionDays: 7 });
    const record = (id: string, home: string, days: number, file = id) =>
      db.insert(schema.recordings).values({
        id,
        deviceId: home,
        householdId: home,
        filename: file + ".mp4",
        source: "camera",
        durationSeconds: 20,
        startedAt: new Date(now.getTime() - days * 86400000),
      });
    await record("old", "a", 7);
    await record("recent", "a", 6);
    await record("expired", "a", 10, "shared");
    await record("shared", "b", 10);
    await record("pastDefault", "b", 31);
    for (const [id, changes] of Object.entries({
      routine: {},
      unknown: { routineMatch: false },
      kept: { routineRule: null },
      review: { reviewed: true },
      feed: { source: "scheduled-feed" },
      young: { startedAt: new Date(+now - 2 * 86400000 + 1) },
    })) {
      await db.insert(schema.recordings).values({
        id,
        householdId: "a",
        deviceId: "a",
        source: "animal-camera",
        filename: id + ".mp4",
        durationSeconds: 5,
        startedAt: new Date(+now - 2 * 86400000),
        routineMatch: true,
        routineRule: { minutes: 30, petIds: ["one"] },
        ...changes,
      });
    }
    await mkdir(join(dir, "frames"));
    for (const file of [
      "old.mp4",
      "old.jpg",
      "recent.mp4",
      "shared.mp4",
      "shared.jpg",
      "frames/old-5.jpg",
      "frames/expired-1.jpg",
      "frames/shared-0.jpg",
      "unrelated.jpg",
    ])
      await writeFile(join(dir, file), "test");
    await expireRecordings(db, dir, now.getTime());
    expect(
      (await db.select().from(schema.recordings)).map((r) => r.id).sort(),
    ).toEqual([
      "feed",
      "kept",
      "recent",
      "review",
      "shared",
      "unknown",
      "young",
    ]);
    expect(await db.select().from(schema.recordingCleanup)).toHaveLength(0);
    expect(
      (await readdir(dir)).filter((f) => /\.(mp4|jpg)$/.test(f)).sort(),
    ).toEqual(["recent.mp4", "shared.jpg", "shared.mp4", "unrelated.jpg"]);
    expect(await readdir(join(dir, "frames"))).toEqual(["shared-0.jpg"]);
  } finally {
    client.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("an interrupted capture expires only after a day without writes and never removes registered media", async () => {
  const dir = await mkdtemp(join(tmpdir(), "niblie-interrupted-"));
  const client = createClient({ url: "file:" + join(dir, "test.db") });
  const db = drizzle(client, { schema });
  try {
    await migrate(db, {
      migrationsFolder: resolve(import.meta.dir, "../../drizzle"),
    });
    const capture = async () => {
      const { filename, finish } = await beginCapture(dir);
      const id = filename.slice(0, -4);
      const thumbnail = id + ".jpg";
      const marker = `.niblie-${id}.pending`;
      expect(marker).toMatch(pendingCaptureMarker);
      await writeFile(join(dir, filename), "private test clip");
      await writeFile(join(dir, thumbnail), "test image");
      return { filename, thumbnail, marker, finish };
    };
    const abandoned = await capture();
    const registered = await capture();
    const inProgress = await capture();
    const operator = await capture();
    await operator.finish();
    const linked = await capture();
    await rm(join(dir, linked.thumbnail));
    await symlink(join(dir, operator.filename), join(dir, linked.thumbnail));
    const now = new Date();
    await db
      .insert(schema.organization)
      .values({ id: "a", name: "Home", slug: "home", createdAt: now });
    await db.insert(schema.devices).values({
      id: "d",
      householdId: "a",
      name: "Door",
      kind: "camera",
      createdAt: now,
    });
    await db.insert(schema.recordings).values({
      id: "clip",
      householdId: "a",
      deviceId: "d",
      filename: registered.filename,
      durationSeconds: 10,
      startedAt: now,
      source: "camera",
    });
    const day = 86_400_000;
    const recentWrite = new Date(now.getTime() + day);
    await utimes(join(dir, inProgress.thumbnail), recentWrite, recentWrite);
    await expireInterruptedCaptures(db, dir, now.getTime() + day - 60000);
    expect(await readdir(dir)).toContain(abandoned.filename);
    await expireInterruptedCaptures(db, dir, now.getTime() + day + 60000);
    const remaining = await readdir(dir);
    for (const name of [
      abandoned.filename,
      abandoned.thumbnail,
      abandoned.marker,
      registered.marker,
      operator.marker,
    ])
      expect(remaining).not.toContain(name);
    for (const kept of [registered, operator, inProgress, linked]) {
      expect(remaining).toContain(kept.filename);
      expect(remaining).toContain(kept.thumbnail);
    }
    expect(remaining).toContain(inProgress.marker);
    await expireInterruptedCaptures(db, dir, now.getTime() + 2 * day + 60000);
    expect(await readdir(dir)).not.toContain(inProgress.filename);
    await expireInterruptedCaptures(db, join(dir, "not-created"));
  } finally {
    client.close();
    await rm(dir, { recursive: true, force: true });
  }
});
