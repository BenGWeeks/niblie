import { expect, test } from "bun:test";
import {
  activityView,
  activityLanes,
  laneCounts,
  laneMarkers,
  groupMoments,
  fullDay,
  minuteLabel,
  panWindow,
  ranges,
  zoomAround,
} from "./activity-lanes";
import {
  hasSuggestedIdentity,
  petProfileMoments,
  needsIdentityReview,
} from "./moment-activity";
import type { Device, Pet, Recording } from "./types";

const pets: Pet[] = ["one", "two"].map((id) => ({
  id,
  name: id,
  species: "Cat",
  color: "green",
}));
const devices: Device[] = [
  { id: "a", name: "First", kind: "camera", enabled: true },
  { id: "b", name: "Second", kind: "camera-feeder", enabled: true },
  { id: "c", name: "Water", kind: "fountain", enabled: true },
];
const clip: Recording = {
  id: "x",
  deviceId: "a",
  source: "animal-camera",
  durationSeconds: 20,
  startedAt: "2026-07-01T09:03:00.000Z",
  reviewed: false,
};
const shared = { ...clip, petIds: ["one", "two"] };
const guess: Recording = {
  ...clip,
  recognition: {
    model: "fixture",
    matches: [
      { petId: "two", similarity: 0.9, margin: 0.4, support: 2, frames: 3 },
    ],
    status: "matched",
    reason: "seen",
    referenceCount: 2,
    maxVisibleAnimals: 1,
  },
};

test("one recording can be in both pet lanes and only one camera lane", () => {
  const { moments } = activityView(
    [shared, { ...clip, id: "y", deviceId: "b" }],
    fullDay,
    "UTC",
  );
  expect(
    activityLanes("pets", moments, pets, devices).map((row) => [
      row.id,
      row.moments.map((m) => m.clip.id),
    ]),
  ).toEqual([
    ["one", ["x"]],
    ["two", ["x"]],
    ["other", ["y"]],
  ]);
  expect(
    activityLanes("cameras", moments, pets, devices).map((row) => [
      row.id,
      row.moments.map((m) => m.clip.id),
    ]),
  ).toEqual([
    ["a", ["x"]],
    ["b", ["y"]],
  ]);
  // An individual profile must not gain extra pet rows from a shared clip.
  expect(
    activityLanes("pets", [moments[0]], pets, devices, pets[0]).map(
      (r) => r.id,
    ),
  ).toEqual(["one"]);
});
test("review replaces suggestions, while unassigned clips remain reachable", () => {
  for (const [recording, expected, suggested] of [
    [guess, "two", true],
    [
      { ...guess, petIds: ["one"], identityReviewedAt: clip.startedAt },
      "one",
      false,
    ],
    [{ ...guess, animalReview: "none" }, "other", false],
    [{ ...guess, identityReviewedAt: clip.startedAt }, "other", false],
    [{ ...clip, petId: "former-pet" }, "other", false],
  ] satisfies [Recording, string, boolean][]) {
    const rows = activityLanes(
      "pets",
      activityView([recording], fullDay, "UTC").moments,
      pets,
      devices,
    );
    expect(rows.filter((r) => r.moments.length).map((r) => r.id)).toEqual([
      expected,
    ]);
    expect(hasSuggestedIdentity(recording)).toBe(suggested);
  }
});
test("a confirmed still for one pet keeps another pet's pending guess in Training only", () => {
  const part: Recording = {
    ...guess,
    id: "shared-still",
    petId: "one",
    petIds: ["one"],
    animalReview: "animals",
    identityReviewedAt: clip.startedAt,
    recognition: {
      ...guess.recognition!,
      stillLabels: [
        {
          petId: "one",
          preview: {
            frame: 2,
            phase: "middle",
            box: [5, 6, 40, 50],
            detectionScore: 0.78,
          },
        },
      ],
    },
  };
  expect(needsIdentityReview(part)).toBe(true);
  expect(petProfileMoments([part], "one")).toEqual([part]);
  expect(petProfileMoments([part], "two")).toEqual([]);
  const ordinary = { ...guess, id: "ordinary" };
  expect(petProfileMoments([part, ordinary, shared], "two")).toEqual([
    ordinary,
    shared,
  ]);
  const view = activityView([part, ordinary, shared], fullDay, "UTC");
  const rows = activityLanes("pets", view.moments, pets, devices);
  expect(rows.map(laneCounts)).toEqual([
    { count: 2, suggestions: 0 },
    { count: 1, suggestions: 1 },
  ]);
  expect(
    laneCounts(activityLanes("cameras", view.moments, pets, devices)[0]),
  ).toEqual({ count: 3, suggestions: 0 });
});

test("a dense hour preserves every moment and pins the selection on both axes", () => {
  const clips = Array.from({ length: 1002 }, (_, i) => ({
    ...shared,
    id: String(i),
    startedAt: new Date(Date.parse(clip.startedAt) + i * 3000).toISOString(),
  }));
  for (const width of [175, 1000]) {
    const view = activityView(clips, { start: 540, zoom: 2 }, "UTC");
    for (const mode of ["pets", "cameras"] as const) {
      const lanes = activityLanes(mode, view.moments, pets, devices).filter(
        (r) => r.moments.length,
      );
      for (const row of lanes) {
        const marks = laneMarkers(row.moments, view, "437", width, width < 500);
        expect(marks.flatMap((m) => m.clips)).toEqual(clips);
        expect(marks.length).toBeLessThan(25);
        expect(marks.filter((m) => m.selected)).toHaveLength(1);
        expect(marks.find((m) => m.selected)?.x).toBeCloseTo(
          ((180 + 437 * 3) / 3600) * width,
          5,
        );
        for (let i = 1; i < marks.length; i++)
          expect(marks[i].x - marks[i - 1].x).toBeGreaterThanOrEqual(
            width < 500 ? 30 : 48,
          );
      }
    }
  }
});
test("local calendar times, repeated hours and rolling device times remain distinct", () => {
  const first = { ...clip, startedAt: "2026-10-25T00:30:00Z" };
  const second = { ...clip, id: "second", startedAt: "2026-10-25T01:30:00Z" };
  const view = activityView(
    [second, first],
    { start: 60, zoom: 2 },
    "Europe/London",
  );
  expect(view.moments.map((m) => [m.minute, m.clip.id])).toEqual([
    [90, "x"],
    [90, "second"],
  ]);
  const rollingFrom = Date.parse(first.startedAt) - 3600000;
  const rolling = activityView(
    [second, first],
    fullDay,
    "Europe/London",
    rollingFrom,
  );
  expect(rolling.moments.map((m) => m.minute)).toEqual([60, 120]);
  expect(
    activityView(
      [second, first],
      { start: 60, zoom: 2 },
      "Europe/London",
      rollingFrom,
    ).moments.map((m) => m.clip.id),
  ).toEqual(["second"]);
  expect(activityView([clip], fullDay, "Europe/London").moments[0].minute).toBe(
    603,
  );
  expect(minuteLabel(0, true)).toBe("12:00 am");
  expect(minuteLabel(720, true)).toBe("12:00 pm");
  expect(minuteLabel(1440, false)).toBe("24:00");
});
test("zoom retains the selected time and pan stops at each day boundary", () => {
  for (const minute of [0, 1, 410, 984, 1140, 1439.9]) {
    for (const [zoom, span] of ranges.entries()) {
      const range = zoomAround(zoom, minute);
      expect(range.start).toBeLessThanOrEqual(minute);
      expect(range.start + span).toBeGreaterThan(minute);
      expect(range.start + span).toBeLessThanOrEqual(1440);
    }
  }
  expect(panWindow({ start: 5 * 60, zoom: 1 }, -1).start).toBe(0);
  expect(panWindow({ start: 13 * 60, zoom: 1 }, 1).start).toBe(18 * 60);
  expect(panWindow({ start: 18 * 60, zoom: 1 }, 1).start).toBe(1440);
  expect(panWindow({ start: 0, zoom: 1 }, -1).start).toBe(-360);
});

test("group navigation follows only the clicked lane's five clips in playback order", () => {
  const clips = Array.from({ length: 5 }, (_, i) => ({
    ...shared,
    id: `group-${i}`,
    startedAt: new Date(Date.parse(clip.startedAt) + i * 5000).toISOString(),
  }));
  const view = activityView(
    [
      ...clips.slice().reverse(),
      { ...clip, id: "another-pet", petId: "two" },
      {
        ...clip,
        id: "different-hour",
        petId: "one",
        startedAt: "2026-07-01T16:00:00.000Z",
      },
      { ...clip, id: "water", deviceId: "c" },
    ],
    fullDay,
    "UTC",
  );
  const rows = activityLanes("pets", view.moments, pets, devices);
  const marker = laneMarkers(rows[0].moments, view, "", 900, false)[0];
  const group = {
    laneId: rows[0].id,
    clipIds: new Set(marker.clips.map((item) => item.id)),
  };
  expect(group.clipIds.size).toBe(5);
  for (const item of clips) {
    expect(
      groupMoments(rows, group, item.id)?.moments.map((m) => m.clip),
    ).toEqual(clips);
  }
  expect(groupMoments(rows, group, "another-pet")).toBeNull();
  expect(groupMoments(rows, group, "different-hour")).toBeNull();
  expect(groupMoments(rows, null, clips[0].id)).toBeNull();
  const byDevice = activityLanes("cameras", view.moments, pets, devices);
  expect(groupMoments(byDevice, group, clips[0].id)).toBeNull();
  expect(
    byDevice.find((row) => row.id === "c")?.moments.map((m) => m.clip.id),
  ).toEqual(["water"]);
});
