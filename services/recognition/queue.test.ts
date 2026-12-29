import { test, expect } from "bun:test";
import { createHash } from "node:crypto";
import { versions, RetryQueue, diagnosticId, type Clip } from "./queue";
import type { Reference } from "./matching";

const previous = {
  status: "uncertain",
  maxVisibleAnimals: 1,
  referenceVersion: "same",
  pipelineVersion: "old",
};
const clip = (
  id: string,
  recognition: Clip["recognition"] = null,
  source = "animal-camera",
): Clip => ({
  id,
  filename: "synthetic.mp4",
  durationSeconds: 10,
  source,
  recognition,
});
test("pipeline revisions do not change the reviewer evidence hash or encode display metadata", () => {
  const refs: Reference[] = [
    {
      id: "photo",
      petId: "cat",
      species: "Cat",
      source: "gallery",
      version: "image",
    },
  ];
  const profile = { id: "cat", species: "Cat", breed: null, color: "#abcdef" };
  const before = versions(refs, [profile], "model");
  expect(before.referenceVersion).toBe(
    createHash("sha256")
      .update("appearance-v5-full-presence")
      .update(JSON.stringify(refs))
      .digest("hex"),
  );
  const recolored = { ...profile, color: "#123456" };
  expect(versions(refs, [recolored], "model")).toEqual(before);
  for (const after of [
    versions(refs, [profile], "other"),
    versions(
      refs,
      [{ ...profile, identifyingFeatures: "White paws" }],
      "model",
    ),
    versions(refs, [{ ...profile, breed: "Siamese" }], "model"),
  ]) {
    expect(after.referenceVersion).toBe(before.referenceVersion);
    expect(after.pipelineVersion).not.toBe(before.pipelineVersion);
  }
  expect(versions([], [], "model").referenceVersion).not.toBe(
    before.referenceVersion,
  );
});
test("an upgrade retries only uncertainty with animal evidence, protecting reviews including manual retries", () => {
  const q = new RetryQueue();
  const pending = [
    clip("empty", { ...previous, maxVisibleAnimals: 0 }),
    clip("negative", { ...previous, presenceVerified: false }),
    clip("matched", { ...previous, status: "matched" }),
    clip("declined", { ...previous, reason: "Guess dismissed by a reviewer." }),
    clip("partial", {
      ...previous,
      status: "matched",
      reason: "Remaining guesses await review.",
    }),
    clip("done", { ...previous, pipelineVersion: "new" }),
    clip("retry", previous),
    clip("fresh", null, "motion-camera"),
  ];
  expect(q.batch(pending, "same", "new").map((c) => c.id)).toEqual([
    "fresh",
    "retry",
  ]);
  for (const id of ["declined", "partial"]) {
    expect(q.batch(pending, "same", "new", { onlyRecording: id })).toEqual([]);
    expect(
      q
        .batch(pending, "changed", "new", { onlyRecording: id })
        .map((c) => c.id),
    ).toEqual([id]);
  }
});
test("a species upgrade rechecks pending goat stills while preserving human decisions", () => {
  const q = new RetryQueue();
  const goat = { id: "goat", species: "Pygmy goat", breed: null };
  const cat = { id: "cat", species: "Cat", breed: null };
  const match = (petId: string) => ({
    petId,
    preview: {
      frame: 1,
      phase: "middle" as const,
      box: [1, 2, 30, 50],
      detectionScore: 0.9,
    },
  });
  const matched = { ...previous, status: "matched", matches: [match(goat.id)] };
  const pending = [
    clip("old-goat", matched),
    clip("mixed", { ...matched, matches: [match(cat.id), match(goat.id)] }),
    clip("cat", { ...matched, matches: [match(cat.id)] }),
    clip("current", { ...matched, pipelineVersion: "new" }),
    clip("declined", { ...matched, reason: "Guess dismissed by a reviewer." }),
    clip("partial", { ...matched, reason: "Remaining guesses await review." }),
    clip("fresh"),
  ];
  const ids = q
    .batch(pending, "same", "new", { animals: [goat, cat] })
    .map((c) => c.id);
  expect(ids).toEqual(["fresh", "old-goat", "mixed"]);
});
test("failed clips cool down, make room for new arrivals, then retry", () => {
  const q = new RetryQueue();
  const pending = Array.from({ length: 20 }, (_, i) => clip(String(i)));
  const first = q.batch(pending, "same", "new", { now: 0 });
  for (const c of first) expect(q.defer(c.id, 0)).toBe(30);
  expect(q.batch(pending, "same", "new", { now: 1000 })[0].id).toBe("10");
  expect(q.batch(pending, "same", "new", { now: 30000 })[0].id).toBe("0");
  expect(q.defer("0", 30000)).toBe(60);
  q.done("0");
  expect(q.defer("0", 30000)).toBe(30);
  expect(diagnosticId("sensitive-private-id")).toMatch(/^[a-f0-9]{12}$/);
});
