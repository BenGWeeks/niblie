import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db, saveOnContention } from "./db";
import { householdReports } from "./feed-history";
import { HttpError } from "./http-error";
import type { FeedCheck, FeedReport } from "./manual-feed";
import { feedAlertDismissals as dismissals } from "./schema";

// A rename or a refresh isn't a new incident. A late receipt changing the
// outcome, or a new dated report at the same scheduled time, is new evidence.
export function feedAlertId(report: FeedCheck | FeedReport) {
  const version =
    "requestedAt" in report
      ? ["manual", report.deviceId, report.id, report.summary]
      : [
          "scheduled",
          report.deviceId,
          report.time,
          report.capturedAt,
          report.output?.expected,
          report.output?.actual,
        ];
  return createHash("sha256").update(JSON.stringify(version)).digest("hex");
}

type Change = { alertId: string; dismissed: boolean };

export async function feedBanners(
  { householdId, memberId }: { householdId: string; memberId: string },
  change?: Change,
) {
  const reports = await householdReports(householdId);
  const current = reports
    .filter((r) => "requestedAt" in r || r.status === "failed")
    .map((r) => ({ ...r, alertId: feedAlertId(r) }));
  const member = eq(dismissals.memberId, memberId);
  if (change) {
    const report = current.find((r) => r.alertId === change.alertId);
    if (!report)
      throw new HttpError(
        409,
        "This alert has changed. Refresh to see the latest report.",
      );
    const { alertId, deviceId } = report;
    const kind = "requestedAt" in report ? "manual" : "scheduled";
    if (change.dismissed) {
      await saveOnContention((writer) =>
        writer
          .insert(dismissals)
          .values({ memberId, deviceId, kind, alertId })
          .onConflictDoUpdate({
            target: [dismissals.memberId, dismissals.deviceId, dismissals.kind],
            set: { alertId },
          }),
      );
    } else {
      await saveOnContention((writer) =>
        writer
          .delete(dismissals)
          .where(and(member, eq(dismissals.alertId, alertId))),
      );
    }
  }
  const hidden = new Set(
    (
      await db.select({ id: dismissals.alertId }).from(dismissals).where(member)
    ).map((row) => row.id),
  );
  const visible = current.filter((r) => !hidden.has(r.alertId));
  return {
    checks: visible.filter((r) => "requestedAt" in r),
    alerts: visible.filter((r) => "status" in r),
    dismissed: current.filter((r) => hidden.has(r.alertId)),
  };
}
