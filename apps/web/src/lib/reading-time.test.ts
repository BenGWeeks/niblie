import { expect, test } from "bun:test";
import { readingPeriod } from "./reading-time";

test("a fresh water sample stays on the day it was recorded in the display time zone", () => {
  const sample = "2026-06-02T22:59:00Z";
  const now = Date.parse("2026-06-02T23:01:00Z");
  expect(readingPeriod(sample, now, "Europe/London")).toBe("other-day");
  expect(readingPeriod(sample, now, "UTC")).toBe("current");
  expect(readingPeriod(sample, now, "America/New_York")).toBe("current");
});

test("missing, overdue and future samples cannot masquerade as current water readings", () => {
  const now = Date.parse("2026-12-18T14:00:00Z");
  const zone = "Europe/London";
  expect(readingPeriod(null, now, zone)).toBe("unknown");
  expect(readingPeriod("invalid", now, zone)).toBe("unknown");
  expect(readingPeriod("2026-12-18T13:49:59Z", now, zone)).toBe("stale");
  expect(readingPeriod("2026-12-18T13:50:00Z", now, zone)).toBe("current");
  expect(readingPeriod("2026-12-18T14:00:00Z", now, zone, true)).toBe("stale");
  expect(readingPeriod("2026-12-18T14:01:00Z", now, zone)).toBe("stale");
});
