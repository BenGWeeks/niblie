import { expect, test } from "bun:test";
import { calendarDay, weightTimestamp } from "./calendar-day";

test("weight dates use the account time zone, including local midnight and clock changes", () => {
  const now = new Date("2026-10-27T00:15:00Z");
  for (const zone of [
    "Pacific/Kiritimati",
    "America/Los_Angeles",
    "Europe/London",
    "Asia/Kathmandu",
    "Etc/GMT+12",
  ]) {
    expect(weightTimestamp(calendarDay(now, zone), zone, now)).toBe(
      now.toISOString(),
    );
    for (const day of ["2024-02-29", "2026-03-29", "2026-10-25"]) {
      expect(calendarDay(weightTimestamp(day, zone, now), zone)).toBe(day);
    }
  }
});
test("a weight cannot be entered for an invalid or future day", () => {
  const now = new Date("2026-10-27T00:15:00Z");
  for (const day of ["2025-02-29", "2026-10-27", "", "2026-07-32"])
    expect(() => weightTimestamp(day, "America/Los_Angeles", now)).toThrow();
});
