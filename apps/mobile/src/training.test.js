import { expect, test } from "bun:test";
import { playbackTime, reviewExpectation, scrubTime } from "./labels";

test("scrubbing clamps both ends of the moment and displays elapsed / total", () => {
  expect(scrubTime(-20, 200, 150)).toBe(0);
  expect(scrubTime(100, 200, 150)).toBe(75);
  expect(scrubTime(300, 200, 150)).toBe(150);
  expect(scrubTime(10, 0, 30)).toBe(0);
  expect(playbackTime(75.99)).toBe("1:15");
  expect(playbackTime(0)).toBe("0:00");
  expect(playbackTime(150)).toBe("2:30");
});
test("a manual correction guards the human labels even when a previous guess remains", () => {
  const guess = {
    recognition: {
      status: "matched",
      matches: [{ petId: "a" }],
      referenceVersion: "v1",
    },
  };
  expect(reviewExpectation(guess)).toEqual({
    expectedGuess: { version: "v1", petIds: ["a"] },
  });
  const reviewedAt = "2026-01-01T00:00:00.000Z";
  expect(
    reviewExpectation({
      ...guess,
      identityReviewedAt: reviewedAt,
      petIds: ["b", "c"],
      animalReview: "animals",
    }),
  ).toEqual({
    expectedReview: { reviewedAt, petIds: ["b", "c"], animalReview: "animals" },
  });
  expect(
    reviewExpectation({
      ...guess,
      identityReviewedAt: reviewedAt,
      animalReview: "none",
    }),
  ).toEqual({
    expectedReview: { reviewedAt, petIds: [], animalReview: "none" },
  });
  expect(reviewExpectation({})).toEqual({
    expectedReview: {
      reviewedAt: null,
      petIds: [],
      animalReview: "unidentified",
    },
  });
});
