import { expect, test } from "bun:test";
import {
  decideStill,
  frameTime,
  reviewTarget,
  targetKey,
} from "./still-review";
import { needsIdentityReview } from "./moment-activity";
import type { IdentityRecognition, Recording, ReviewPreview } from "./types";
import {
  reviewEvidence,
  reviewExpectation,
  trainingExpectation,
} from "./training-queue";

const preview: ReviewPreview = {
  frame: 4,
  phase: "middle",
  box: [10, 20, 150, 280],
  detectionScore: 0.91,
};
const second = { ...preview, box: [160, 20, 310, 260] };
const match = {
  petId: "a",
  similarity: 0.72,
  support: 3,
  frames: 3,
  margin: 0.1,
  preview,
};
const guesses: IdentityRecognition = {
  model: "example",
  maxVisibleAnimals: 2,
  status: "matched",
  matches: [match, { ...match, petId: "b", preview: second }],
  referenceCount: 3,
  reason: "example",
};
test("the frame and its animal are both pinned even on a multi-pet still", () => {
  const a = reviewTarget(guesses)!;
  expect(a.petId).toEqual("a");
  expect(a.key).not.toEqual(targetKey(second));
  expect(frameTime(a.preview, 12)).toBe("0:04");
  expect(frameTime({ ...a.preview, phase: "start" }, 24)).toBe("0:08");
  expect(
    decideStill(guesses, {
      target: targetKey({ ...preview, frame: 3 }),
      petId: "a",
    }),
  ).toBeUndefined();
  expect(
    decideStill(guesses, { target: targetKey(second), petId: "a" }),
  ).toBeUndefined();
  expect(reviewTarget({ ...guesses, matches: [match, match] })).toBeUndefined();
  expect(
    reviewTarget({ ...guesses, matches: [{ ...match, preview: undefined }] }),
  ).toBeUndefined();
  const one = decideStill(guesses, { target: a.key, petId: "c" })!;
  expect(one.confirmed).toEqual(["c"]);
  expect(one.recognition.stillLabels).toEqual([{ petId: "c", preview }]);
  const clip = {
    recognition: one.recognition,
    identityReviewedAt: new Date().toISOString(),
    petIds: one.confirmed,
    petId: "c",
    animalReview: "animals",
  } as Recording;
  expect(needsIdentityReview(clip)).toBe(true);
  expect(trainingExpectation(clip).expectedGuess.petIds).toEqual(["b"]);
  expect(reviewExpectation(clip).expectedReview?.petIds).toEqual(["c"]);
  expect(reviewEvidence(clip)?.target?.key).toEqual(targetKey(second));
  const two = decideStill(one.recognition, {
    target: targetKey(second),
    petId: "b",
  })!;
  expect(two.confirmed).toEqual(["c", "b"]);
  expect(two.recognition.stillLabels?.[1]).toEqual({
    petId: "b",
    preview: second,
  });
  expect(needsIdentityReview({ ...clip, recognition: two.recognition })).toBe(
    false,
  );
  const rejected = decideStill(one.recognition, {
    target: targetKey(second),
    petId: null,
  })!;
  expect(rejected.confirmed).toEqual(["c"]);
  expect(rejected.retry).toBe(false);
});
test("a single No requests a new identity only for the same subject and keeps the rest of the recording unlabelled", () => {
  const result = decideStill(
    { ...guesses, matches: [match] },
    { target: targetKey(preview), petId: null },
  )!;
  expect(result.recognition.retryPreview).toEqual(preview);
  expect(result.recognition.excludedPetIds).toEqual(["a"]);
  expect(result.recognition.retryRequested).toBe(true);
  expect(result.confirmed).toHaveLength(0);
});
