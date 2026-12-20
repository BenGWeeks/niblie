import { ranges, type ActivityRange } from "./activity-lanes";
import type { ScheduleSnapshot } from "./manual-feed";

type Plans = ScheduleSnapshot["feedingPlans"];
type Window = { day: string } | { rollingFrom: number; timeZone: string };
export type ScheduledFeed = { minute: number; time: string; weekday: string };
const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// A saved plan describes a local wall time. It is never evidence of delivery.
// Only use recurring plans, not a stale "next feed" without a calendar date.
export function activitySchedule(
  plans: Plans,
  { start, zoom }: ActivityRange,
  window: Window,
): ScheduledFeed[] {
  if (!plans?.length) return [];
  const end = start + ranges[zoom];
  const times = new Map<string, Set<string>>();
  for (const { days, time } of plans) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) continue;
    for (const day of days) {
      if (!times.has(day)) times.set(day, new Set());
      times.get(day)!.add(time);
    }
  }

  const marks: ScheduledFeed[] = [];
  if ("day" in window) {
    // day is already the calendar date in the user's display zone. The day
    // timeline uses a fixed 00:00–24:00 wall clock, even across DST.
    const weekday = weekdays[new Date(window.day + "T00:00:00Z").getUTCDay()];
    for (const time of times.get(weekday) ?? []) {
      const [h, m] = time.split(":").map(Number);
      const minute = h * 60 + m;
      if (minute >= start && minute < end)
        marks.push({ minute, time, weekday });
    }
    return marks.sort((a, b) => a.minute - b.minute);
  }

  // Rolling device windows measure elapsed time, excluding their left edge.
  // Walk actual minute boundaries to skip nonexistent wall times and retain
  // both occurrences of a repeated hour without assuming a fixed zone offset.
  const { rollingFrom, timeZone } = window;
  const clock = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
  const first = Math.floor(rollingFrom / 60000) + start + 1;
  for (let at = first * 60000; at <= rollingFrom + end * 60000; at += 60000) {
    const parts = clock.formatToParts(at);
    const weekday = parts.find((p) => p.type === "weekday")!.value;
    const time =
      parts.find((p) => p.type === "hour")!.value +
      ":" +
      parts.find((p) => p.type === "minute")!.value;
    if (times.get(weekday)?.has(time)) {
      marks.push({ minute: (at - rollingFrom) / 60000, time, weekday });
    }
  }
  return marks;
}
