import { expect, test } from "bun:test";
import {
  activitySummary,
  selectedObservation,
  summaryHighlights,
  weightSummary,
} from "./pet-summary";

const zone = "Europe/London";
const day = "2026-06-05";
const at = new Date("2026-06-04T23:12:00Z");

test("latest and previous weights stay with their dates and precision", () => {
  expect(
    weightSummary(
      [
        { measuredAt: at, datePrecision: "day", grams: 2800 },
        {
          measuredAt: new Date("2025-08-01"),
          datePrecision: "month",
          grams: 3100,
        },
      ],
      zone,
    ),
  ).toBe(
    "The latest weight was 2.8 kg on 5 June 2026, compared with 3.1 kg in August 2025.",
  );
  expect(weightSummary([], zone)).toBe("No weight has been recorded yet.");
});

test("daily counts follow local midnight and include distinct cameras", () => {
  const clips = [
    { at, deviceId: "a" },
    { at, deviceId: "b" },
    { at: new Date("2026-06-04T21:00:00Z"), deviceId: "b" },
  ];
  expect(activitySummary(clips, day, zone)).toContain(
    "2 confirmed sightings today on 2 cameras. There were 3",
  );
});

test("model selections cannot invent statements, move past notes to today or mix categories", () => {
  const entries = summaryHighlights(
    [{ date: "2026-06-04", note: "No change in appetite." }],
    { at, camera: "Hall" },
    { measuredAt: at, datePrecision: "day", grams: 2800 },
    3000,
    day,
    zone,
  );
  expect(selectedObservation(entries, 0, "health", day)).toContain(
    "4 June 2026 · “No change in appetite.”",
  );
  expect(selectedObservation(entries, 0, "activity", day)).toBeNull();
  expect(selectedObservation(entries, 1, "activity", day)).toContain(
    "00:12 on Hall",
  );
  expect(selectedObservation(entries, 2, "health", day)).toContain(
    "0.2 kg below the saved target of 3 kg",
  );
  expect(selectedObservation(entries, 2, "activity", day)).toBeNull();
  expect(selectedObservation(entries, -1, "health", day)).toBeNull();
  expect(selectedObservation(entries, 20, "health", day)).toBeNull();
});
