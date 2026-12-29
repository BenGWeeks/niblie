import { expect, test } from "bun:test";
import {
  compactMoments,
  routineMatch,
  groupedActivity,
  type RoutineRule,
} from "./routine-moments";
import { activityMatch } from "./activity-notifications";
import type { IdentityRecognition, Recording } from "./types";
const rule: RoutineRule = { petIds: ["regular"], minutes: 30 };
const result: IdentityRecognition = {
  model: "fixture",
  reason: "fixture",
  status: "matched",
  appearanceChecked: true,
  allDetectionsMatched: true,
  presenceVerified: true,
  referenceCount: 3,
  maxVisibleAnimals: 1,
  matches: [
    { petId: "regular", similarity: 0.9, margin: 0.2, support: 3, frames: 4 },
  ],
};
const clip: Recording = {
  id: "one",
  deviceId: "porch",
  source: "animal-camera",
  startedAt: new Date(1000).toISOString(),
  reviewed: false,
  durationSeconds: 5,
  routineRule: rule,
  recognition: result,
  routineMatch: true,
};
test("only a complete, checked match qualifies for shorter retention", () => {
  expect(routineMatch(rule, result)).toBe(true);
  for (const change of [
    { appearanceChecked: false },
    { allDetectionsMatched: undefined },
    { presenceVerified: false },
    { maxVisibleAnimals: 2 },
    { matches: [] },
    { matches: [{ ...result.matches[0], petId: "unexpected" }] },
  ])
    expect(routineMatch(rule, { ...result, ...change })).toBe(false);
  expect(routineMatch(null, result)).toBe(false);
});
test("one representative per camera per interval keeps other visitors, reviews and feeds", () => {
  const other = { ...clip, id: "other", deviceId: "other" };
  const next = {
    ...clip,
    id: "next",
    startedAt: new Date(1800000).toISOString(),
  };
  const unknown = {
    ...clip,
    id: "unknown",
    recognition: null,
    routineMatch: false,
  };
  const clips = [unknown, clip, other, next, { ...clip, id: "two" }];
  expect(compactMoments(clips)).toEqual([clip, other, next]);
  expect(clips.length).toBe(5);
  const follows = { pets: { regular: 1 }, devices: { porch: 1 } };
  const names = new Map([["regular", "Example"]]);
  expect(activityMatch(clip, follows, names)).toBeUndefined();
  expect(activityMatch(unknown, follows, names)).toBeUndefined();
  const exceptions: Partial<Recording>[] = [
    { protectedActivity: true },
    { routineRule: null },
    { reviewed: true },
    { identityReviewedAt: clip.startedAt },
    { source: "scheduled-feed" },
    { estimatedGrams: 1 },
    { cameraEvents: ["person"] },
    { cameraEvents: ["vehicle"] },
    { routineMatch: false },
  ];
  for (const change of exceptions) {
    const keep = { ...clip, ...change };
    expect(groupedActivity(keep)).toBe(false);
    expect(activityMatch(keep, follows, names)).toBeDefined();
  }
});
