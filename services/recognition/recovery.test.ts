import { expect, test } from "bun:test";
import { clearSubjects } from "./recovery";
import {
  skipReview,
  classifyReview,
} from "../../apps/web/src/lib/adaptive-review";
import type { IdentityRecognition } from "../../apps/web/src/lib/types";
const group = {
  box: [0, 0, 200, 100],
  species: "sheep",
  clear: true,
  embedding: [],
  detectionScore: 0.91,
};
const left = { ...group, box: [0, 0, 98, 100] },
  right = { ...group, box: [100, 0, 200, 100] };
const preview = {
  frame: 2,
  phase: "middle" as const,
  box: group.box,
  detectionScore: 0.91,
};
const match = {
  petId: "a",
  preview,
  frames: 3,
  support: 2,
  similarity: 0.64,
  margin: 0.09,
};
const r: IdentityRecognition = {
  status: "matched",
  matches: [match],
  model: "fixture",
  referenceCount: 4,
  maxVisibleAnimals: 1,
  reason: "fixture",
};
test("a merged box can yield two clean detections, never fabricated halves", () => {
  expect(clearSubjects([group, left, right], [preview], "middle", 2)).toEqual([
    left,
    right,
  ]);
  expect(clearSubjects([group], [preview], "middle", 2)).toEqual([]);
  expect(
    clearSubjects([{ ...left, clear: false }, right], [preview], "middle", 2),
  ).toEqual([right]);
  expect(
    clearSubjects([left, { ...right, box: [52, 0, 180, 100] }], [], "start", 1),
  ).toEqual([]);
});
test("skip does not reject a pet, pin an identity or recycle a skipped crop", () => {
  const skip = skipReview(r, "pending")!;
  expect(skip.excludedPetIds).toBeUndefined();
  expect(skip.trainingState).toBe("deferred");
  expect(skipReview(skip, "again")).toBeUndefined();
  expect(classifyReview("a", r, skip.skippedPreviews).trainingState).toBe(
    "deferred",
  );
  const clearer = {
    ...r,
    matches: [{ ...match, preview: { ...preview, box: left.box } }],
  };
  expect(
    classifyReview("a", clearer, skip.skippedPreviews).trainingState,
  ).toBeUndefined();
  expect(
    skipReview({ ...r, stillLabels: [{ petId: "b", preview }] }, "pin"),
  ).toBeUndefined();
  expect(skipReview({ ...r, retryPreview: preview }, "pin")).toBeUndefined();
  expect(
    skipReview({ ...r, skippedPreviews: [preview, preview] }, "end")
      ?.retryRequested,
  ).toBeUndefined();
});
