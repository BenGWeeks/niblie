import { expect, test } from "bun:test";
import { activitySchedule } from "./activity-schedule";
import { fullDay } from "./activity-lanes";

function plan(time: string, days = ["Sun"]) {
  return { label: "Feed", time, days, amount: 1, unit: "portions" };
}

test("daily schedule follows the chosen calendar day and only marks visible unique times", () => {
  const plans = [
    plan("12:00"),
    plan("00:00"),
    plan("12:00"),
    plan("12:15"),
    plan("23:59"),
    plan("08:30", ["Sat"]),
    plan("25:00"),
  ];
  const sunday = { day: "2026-06-07" };
  expect(activitySchedule(plans, fullDay, sunday).map((m) => m.minute)).toEqual(
    [0, 720, 735, 1439],
  );
  expect(activitySchedule(plans, { start: 720, zoom: 3 }, sunday)).toEqual([
    { minute: 720, time: "12:00", weekday: "Sun" },
  ]);
  expect(activitySchedule(plans, fullDay, { day: "2026-06-06" })).toEqual([
    { minute: 510, time: "08:30", weekday: "Sat" },
  ]);
  expect(activitySchedule(undefined, fullDay, sunday)).toEqual([]);
});

test("rolling schedule respects the chosen zone, day boundary and sub-minute offset", () => {
  const plans = [plan("23:59", ["Sat"]), plan("00:00"), plan("00:02", ["Sat"])];
  expect(
    activitySchedule(
      plans,
      { start: 0, zoom: 3 },
      {
        rollingFrom: Date.parse("2026-06-06T18:28:30Z"),
        timeZone: "Asia/Kolkata",
      },
    ),
  ).toEqual([
    { minute: 0.5, time: "23:59", weekday: "Sat" },
    { minute: 1.5, time: "00:00", weekday: "Sun" },
  ]);
});

test("rolling windows include the right edge and exclude the left like saved moments", () => {
  expect(
    activitySchedule(
      [plan("00:15"), plan("00:30")],
      { start: 15, zoom: 3 },
      { rollingFrom: Date.parse("2026-06-07T00:00:00Z"), timeZone: "UTC" },
    ),
  ).toEqual([{ minute: 30, time: "00:30", weekday: "Sun" }]);
});

test("rolling feed guides skip nonexistent wall minutes and retain the repeated hour", () => {
  function markers(day: string) {
    return activitySchedule(
      [plan("01:30"), plan("02:30")],
      { start: 0, zoom: 1 },
      {
        rollingFrom: Date.parse(day + "T00:00:00Z"),
        timeZone: "Europe/London",
      },
    ).map(({ minute, time }) => [minute, time]);
  }
  expect(markers("2026-03-29")).toEqual([[90, "02:30"]]);
  expect(markers("2026-10-25")).toEqual([
    [30, "01:30"],
    [90, "01:30"],
    [150, "02:30"],
  ]);
});
