import { calendarDay } from "./calendar-day";

export const readingLifetimeMs = 10 * 60 * 1000;

/** A fresh sample just before midnight still belongs to the previous day. */
export function readingPeriod(
  capturedAt: string | null,
  now: number,
  timeZone: string,
  stale = false,
) {
  const recorded = capturedAt ? Date.parse(capturedAt) : NaN;
  if (!Number.isFinite(recorded)) return "unknown";
  if (calendarDay(recorded, timeZone) !== calendarDay(now, timeZone))
    return "other-day";
  if (stale || recorded > now || now - recorded > readingLifetimeMs)
    return "stale";
  return "current";
}
