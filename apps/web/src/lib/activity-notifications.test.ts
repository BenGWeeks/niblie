import { expect, test } from "bun:test";
import { activityMatch, cameraFollowTimes } from "./activity-notifications";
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

test("camera categories are separate, time-scoped and do not replay old alerts after enabling", () => {
  const first = cameraFollowTimes({ porch: 2 }, {}, { porch: ["person"] }, 2);
  const edit = cameraFollowTimes(
    { porch: 2 },
    first,
    { porch: ["person", "vehicle"] },
    70,
  );
  expect(edit).toEqual({ porch: { person: 2, vehicle: 70 } });
  expect(cameraFollowTimes({ porch: 2 }, edit, undefined, 100)).toEqual(edit);
  expect(() =>
    cameraFollowTimes({ porch: 2 }, edit, { elsewhere: ["vehicle"] }, 100),
  ).toThrow();
  const saved = { pets: {}, devices: { porch: 2 }, cameraTypes: edit };
  const motion = { ...clip, recognition: null, source: "motion-camera" };
  expect(activityMatch(motion, saved, names)).toBeUndefined();
  expect(activityMatch(clip, saved, names)).toBeUndefined();
  expect(
    activityMatch({ ...motion, cameraEvents: ["vehicle"] }, saved, names),
  ).toBeUndefined();
  expect(
    activityMatch(
      { ...motion, cameraEvents: ["person", "vehicle"] },
      saved,
      names,
    ),
  ).toBeDefined();
  expect(
    activityMatch(
      {
        ...motion,
        startedAt: new Date(71).toISOString(),
        cameraEvents: ["vehicle"],
      },
      saved,
      names,
    ),
  ).toBeDefined();
  expect(
    activityMatch(clip, { ...saved, pets: { cat: 4 } }, names),
  ).toBeDefined();
});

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
