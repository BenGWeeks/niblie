import { expect, test } from "bun:test";
import { eventKind, needsIdentityReview } from "./moment-activity";
import type { Recording } from "./types";

const moment: Recording = {
  id: "clip",
  deviceId: "camera",
  source: "motion-camera",
  startedAt: "2026-01-01T00:00:00Z",
  durationSeconds: 10,
  reviewed: false,
};
const guess: Recording = {
  ...moment,
  recognition: {
    model: "fixture",
    status: "matched",
    matches: [
      { petId: "cat", similarity: 1, margin: 1, support: 2, frames: 2 },
    ],
    referenceCount: 2,
    maxVisibleAnimals: 1,
    reason: "match",
  },
};

test("review queue excludes missing guesses, confirmed pets and rejected guesses", () => {
  expect(needsIdentityReview(guess)).toBe(true);
  expect(needsIdentityReview(moment)).toBe(false);
  expect(needsIdentityReview({ ...guess, petIds: ["cat"] })).toBe(false);
  expect(needsIdentityReview({ ...guess, petId: "cat" })).toBe(false);
  expect(needsIdentityReview({ ...guess, animalReview: "none" })).toBe(false);
  expect(
    needsIdentityReview({ ...guess, identityReviewedAt: moment.startedAt }),
  ).toBe(false);
});

test("both timelines respect feed windows and explicit no-animal reviews", () => {
  expect(eventKind(moment)).toBe("motion");
  expect(eventKind(guess)).toBe("animal");
  expect(eventKind({ ...guess, source: "scheduled-feed" })).toBe("feed");
  expect(eventKind({ ...moment, source: "animal-camera" })).toBe("animal");
  expect(
    eventKind({ ...guess, source: "animal-camera", animalReview: "none" }),
  ).toBe("motion");
});

test("an identified motion clip has one event category across filters", () => {
  expect(eventKind({ ...moment, petIds: ["cat"] })).toBe("animal");
  expect(eventKind({ ...moment, source: "scheduled-feed-window" })).toBe(
    "feed",
  );
});
