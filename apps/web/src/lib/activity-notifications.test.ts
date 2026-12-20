import { expect, test } from "bun:test";
import { activityMatch } from "./activity-notifications";
import type { IdentityRecognition, Recording } from "./types";

const names = new Map([
  ["cat", "Pebble"],
  ["dog", "Clover"],
]);
const follows = { pets: { cat: 10 }, devices: {} };
const recognition: IdentityRecognition = {
  model: "fixture",
  status: "matched",
  referenceCount: 10,
  maxVisibleAnimals: 1,
  reason: "fixture",
  matches: [{ petId: "cat", similarity: 1, margin: 1, support: 3, frames: 5 }],
};
const clip: Recording = {
  id: "clip",
  deviceId: "porch",
  startedAt: new Date(50).toISOString(),
  durationSeconds: 10,
  reviewed: false,
  source: "animal-camera",
  recognition,
};

test("only a confident, current pet suggestion matches a pet follow", () => {
  expect(activityMatch(clip, follows, names)).toEqual({
    petNames: ["Pebble"],
    suggested: true,
  });
  expect(
    activityMatch(
      { ...clip, recognition: { ...recognition, status: "uncertain" } },
      follows,
      names,
    ),
  ).toBeUndefined();
  expect(
    activityMatch(
      { ...clip, identityReviewedAt: new Date().toISOString() },
      follows,
      names,
    ),
  ).toBeUndefined();
  expect(
    activityMatch({ ...clip, animalReview: "none" }, follows, names),
  ).toBeUndefined();
  expect(
    activityMatch({ ...clip, petIds: ["dog"] }, follows, names),
  ).toBeUndefined();
  expect(
    activityMatch(clip, { pets: { cat: 50 }, devices: {} }, names),
  ).toBeUndefined();
  expect(activityMatch(clip, follows, new Map())).toBeUndefined();
});

test("one camera match represents a shared clip and never includes names outside the home", () => {
  const both = { ...follows, devices: { porch: 2 } };
  expect(
    activityMatch(
      { ...clip, petIds: ["dog", "cat", "cat", "stranger"] },
      both,
      names,
    ),
  ).toEqual({ petNames: ["Clover", "Pebble"], suggested: false });
  expect(activityMatch({ ...clip, animalReview: "none" }, both, names)).toEqual(
    { petNames: [], suggested: false },
  );
  expect(
    activityMatch(
      { ...clip, recognition: null, source: "motion" },
      both,
      names,
    ),
  ).toEqual({ petNames: [], suggested: false });
});
