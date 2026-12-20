import { expect, test } from "bun:test";
import { setTimeout as delay } from "node:timers/promises";
import {
  canScrub,
  playbackTime,
  reviewExpectation,
  scrubAt,
  scrubPreview,
  scrubTime,
} from "./labels";

test("scrubbing clamps both ends of the moment and displays elapsed / total", () => {
  expect(scrubTime(-20, 200, 150)).toBe(0);
  expect(scrubTime(100, 200, 150)).toBe(75);
  expect(scrubTime(300, 200, 150)).toBe(150);
  expect(scrubTime(10, 0, 30)).toBe(0);
  expect(scrubTime(10, NaN, 30)).toBe(0);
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

test("a scrub tracks the same screen position even as playback and the thumb move", () => {
  const track = { left: 56, width: 180, duration: 12 };
  expect([236, 101, 191, 101, -40, 285].map((x) => scrubAt(track, x))).toEqual([
    12, 3, 9, 3, 0, 12,
  ]);
  expect(scrubAt({ left: 30, width: 300, duration: 60 }, 180)).toBe(30);
});

test("an ended Android clip can seek back, unlike a player without media", () => {
  expect(canScrub("idle", 12, 180)).toBe(true);
  expect(canScrub("readyToPlay", 12, 180)).toBe(true);
  expect(canScrub("idle", 0, 180)).toBe(false);
  expect(canScrub("idle", NaN, 180)).toBe(false);
  expect(canScrub("error", 12, 180)).toBe(false);
  expect(canScrub("loading", 12, 180)).toBe(false);
  expect(canScrub("readyToPlay", 12, 0)).toBe(false);
});

test("a stationary press seeks immediately and a paused drag shows its latest frame", async () => {
  const seeks = [];
  const preview = scrubPreview((target) => seeks.push(target));
  preview.move(11);
  expect(seeks).toEqual([11]);
  preview.move(7);
  preview.move(0);
  expect(seeks).toEqual([11]);
  await delay(170);
  expect(seeks).toEqual([11, 0]);
  preview.cancel();
});

test("a delayed preview cannot overwrite a release or a cancelled drag", async () => {
  const seeks = [];
  const preview = scrubPreview((target) => seeks.push(target));
  preview.move(3);
  preview.move(6);
  preview.cancel();
  seeks.push(10);
  await delay(170);
  expect(seeks).toEqual([3, 10]);
});
