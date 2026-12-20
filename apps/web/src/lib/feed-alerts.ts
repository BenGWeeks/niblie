import type { FeedCheck, FeedReport } from "./manual-feed";
import type { NotificationPreferences } from "./notification-preferences";

export function quietNow(settings: NotificationPreferences, now: Date) {
  if (!settings.quietHours) return false;
  const time = new Intl.DateTimeFormat("en-GB", {
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: settings.timeZone,
  }).format(now);
  const { quietStart: start, quietEnd: end } = settings;
  return start <= end
    ? time >= start && time < end
    : time >= start || time < end;
}

// Some feeder exports only include the scheduled time. A newer snapshot
// repeating the same failure is not evidence of a second failed feed.
export function nextFailures(
  reports: (FeedReport | FeedCheck)[],
  previous: Record<string, string>,
  since: Date,
  now: Date,
) {
  const seen = { ...previous };
  const failures: (FeedReport | FeedCheck)[] = [];
  for (const report of reports) {
    const manual = "requestedAt" in report;
    const deviceId = manual ? "manual:" + report.deviceId : report.deviceId;
    // Unlike the static export, local output events carry a distinct instant
    // for each occurrence, including back-to-back failures at the same hour.
    const time = manual
      ? report.id
      : report.output && report.capturedAt
        ? report.capturedAt
        : report.time;
    const capturedAt = manual ? report.requestedAt : report.capturedAt;
    if (!manual && report.status === "success") {
      delete seen[deviceId];
      continue;
    }
    if (seen[deviceId] === time) continue;
    seen[deviceId] = time;
    const checked = Date.parse(capturedAt ?? "");
    if (
      checked > since.getTime() &&
      checked <= now.getTime() &&
      now.getTime() - checked <= 3600000
    )
      failures.push(report);
  }
  return { seen, failures };
}
