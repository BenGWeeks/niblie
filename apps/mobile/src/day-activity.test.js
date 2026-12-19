import { expect, test } from "bun:test";
import { dayActivity, dayPath } from "./day-activity";
import { moveDay } from "./calendar";
import { fullDay, laneMarkers } from "../../web/src/lib/activity-lanes";

const pets = [
  { id: "one", name: "Pepper" },
  { id: "two", name: "Maple" },
];
const devices = [
  { id: "feeder", kind: "camera-feeder", name: "Kitchen", enabled: true },
  { id: "porch", kind: "camera", name: "Porch", enabled: false },
];
function clip(id, minute, fields = {}) {
  return {
    id,
    deviceId: "feeder",
    source: "animal-camera",
    startedAt: "2026-06-10T06:" + minute + ":00Z",
    petIds: ["one"],
    ...fields,
  };
}
const example = {
  pets,
  devices,
  canEdit: true,
  recordings: [
    ...["01", "03", "05", "07", "09"].map((t) => clip(t, t)),
    clip("guess", "20", {
      deviceId: "porch",
      petIds: [],
      recognition: { status: "matched", matches: [{ petId: "two" }] },
    }),
    clip("motion", "24", { petIds: [], source: "local-camera" }),
  ],
};

test("phone Home uses the household calendar and crosses month boundaries", () => {
  expect(dayPath("2026-03-29", "Europe/London")).toBe(
    "/api/v1/day?date=2026-03-29&timeZone=Europe%2FLondon",
  );
  expect(moveDay("2024-03-01", -1)).toBe("2024-02-29");
  expect(moveDay("2025-12-31", 1)).toBe("2026-01-01");
});

test("a five-count marker exposes those exact moments, including on a narrow screen", () => {
  const { rows, stats } = dayActivity(
    example,
    fullDay,
    "Europe/London",
    "pets",
    "all",
  );
  expect(stats).toEqual({ moments: 7, cameras: 2, seen: 1, review: 1 });
  expect(rows.map((r) => [r.id, r.moments.length])).toEqual([
    ["one", 5],
    ["two", 1],
    ["other", 1],
  ]);
  const markers = laneMarkers(rows[0].moments, fullDay, "", 146, false);
  expect(markers).toHaveLength(1);
  expect(markers[0].clips.map((c) => c.id)).toEqual([
    "01",
    "03",
    "05",
    "07",
    "09",
  ]);
  expect(markers[0].moment.minute).toBe(421);
});

test("devices include historic cameras, and filters don't rewrite the daily counts", () => {
  const filtered = dayActivity(
    example,
    { start: 420, zoom: 3 },
    "Europe/London",
    "cameras",
    "animal",
  );
  expect(filtered.view.moments).toHaveLength(5);
  expect(filtered.stats.moments).toBe(7);
  expect(
    dayActivity(example, fullDay, "Europe/London", "cameras", "all").rows.map(
      (r) => r.id,
    ),
  ).toEqual(["feeder", "porch"]);
  expect(
    dayActivity(
      example,
      fullDay,
      "Europe/London",
      "cameras",
      "all",
      pets[1],
    ).view.moments.map((m) => m.clip.id),
  ).toEqual(["guess"]);
  expect(
    dayActivity(
      example,
      fullDay,
      "Europe/London",
      "pets",
      "all",
      undefined,
      devices[0],
    ).stats.review,
  ).toBe(0);
  expect(
    dayActivity(
      example,
      fullDay,
      "Europe/London",
      "pets",
      "motion",
    ).view.moments.map((m) => m.clip.id),
  ).toEqual(["motion"]);
});
