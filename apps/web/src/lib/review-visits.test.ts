import { test, expect } from "bun:test";
import { repeatedReviews, type ReviewClip } from "./review-visits";
const preview = {
  box: [10, 10, 80, 80],
  frame: 0,
  phase: "middle" as const,
  detectionScore: 0.8,
};
const match = {
  petId: "p",
  similarity: 0.65,
  margin: 0.2,
  frames: 4,
  support: 2,
  preview,
};
const recognition = {
  model: "test",
  referenceCount: 4,
  status: "matched" as const,
  maxVisibleAnimals: 1,
  matches: [match],
  reason: "fixture",
};
const clip = (
  seconds: number,
  changes: Partial<ReviewClip> = {},
): ReviewClip => ({
  id: String(seconds),
  deviceId: "cam",
  petId: null,
  petIds: [],
  identityReviewedAt: null,
  animalReview: "unidentified",
  startedAt: new Date(seconds * 1000),
  recognition,
  ...changes,
});
test("one strongest view per bounded visit without chaining or changing labels", () => {
  const better = { ...match, preview: { ...preview, detectionScore: 0.93 } };
  const rows = [
    clip(125),
    clip(60, { recognition: { ...recognition, matches: [better] } }),
    clip(0),
  ];
  expect([...repeatedReviews(rows)]).toEqual(["125"]);
  expect(rows[0].petId).toBeNull();
  rows[1].recognition = {
    ...recognition,
    matches: [{ ...better, petId: "another" }],
  };
  expect(repeatedReviews(rows).size).toBe(0);
});
test("a confirmed still anchors a visit but another animal or a changed scene breaks it", () => {
  const reviewed = clip(40, {
    identityReviewedAt: new Date(),
    petIds: ["p"],
    petId: "p",
    animalReview: "animals",
    recognition: {
      ...recognition,
      matches: [],
      stillLabels: [{ petId: "p", preview }],
    },
  });
  expect(repeatedReviews([reviewed, clip(5)])).toEqual(new Set(["5"]));
  for (const change of [
    { maxVisibleAnimals: 2 },
    { excludedPetIds: ["a"] },
    { matches: [match, match] },
    {
      matches: [
        { ...match, preview: { ...preview, box: [100, 100, 180, 180] } },
      ],
    },
    { matches: [{ ...match, petId: "q" }] },
  ]) {
    expect(
      repeatedReviews([
        reviewed,
        clip(30, { recognition: { ...recognition, ...change } }),
        clip(5),
      ]).size,
    ).toBe(0);
  }
  expect(repeatedReviews([reviewed, clip(5, { deviceId: "other" })]).size).toBe(
    0,
  );
});

test("a manual no-animal or clip decision breaks the chain rather than hiding adjacent animals", () => {
  for (const decision of [
    { animalReview: "none" as const },
    { identityReviewedAt: new Date(), petIds: ["p"] },
    { recognition: { ...recognition, excludedPetIds: ["other"] } },
  ]) {
    expect(repeatedReviews([clip(45), clip(30, decision), clip(15)]).size).toBe(
      0,
    );
  }
});
