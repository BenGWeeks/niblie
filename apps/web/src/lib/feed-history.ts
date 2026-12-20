import { and, desc, eq, gte, isNull, lt, ne } from "drizzle-orm";
import { db } from "./db";
import { devices, manualFeeds } from "./schema";
import { receiptSummary, type FeedReceipt } from "./manual-feed";
import { feedReports } from "./scheduled-feeds";

type Feed = typeof manualFeeds.$inferSelect;
export const claimLifetime = 60000;
// Review expiry governs authorisation only. A committed request can spend
// 11 seconds on the acknowledgement and another 45 seconds on output.
const interruptedAfter = 90000;
function testSummary(row: Feed, status: Feed["status"]) {
  const summary = receiptSummary(
    status,
    row.requestedPortions,
    row.reportedPortions,
  );
  if (row.purpose === "supervised") return "Supervised test · " + summary;
  if (row.purpose !== "empty-test") return summary;
  if (
    row.reportedAt &&
    row.reportedPortions === 1 &&
    row.requestedPortions === 1
  ) {
    const late = row.completedAt && row.reportedAt > row.completedAt;
    return "Empty hopper test · 1 cycle reported" + (late ? " late" : "");
  }
  if (status === "sending") return "Empty hopper test · waiting for the feeder";
  return row.reportedPortions === 0
    ? "Empty hopper test · no cycle reported"
    : "Empty hopper test · cycle unconfirmed";
}

export function receipt(row: Feed): FeedReceipt {
  const {
    id,
    deviceId,
    requestedAt,
    requestedPortions,
    estimatedMilligrams,
    reportedPortions,
    checkedAt,
  } = row;
  // An interrupted server may leave a committed claim without a result. Never
  // resume the motor command. A human must check the feeder to clear the hold.
  const status =
    row.status === "sending" &&
    Date.now() - requestedAt.getTime() >= interruptedAfter
      ? "unknown"
      : row.status;
  return {
    id,
    deviceId,
    requestedAt: requestedAt.toISOString(),
    purpose: row.purpose,
    reportedAt: row.reportedAt?.toISOString() ?? null,
    requestedPortions,
    reportedPortions,
    estimatedGrams:
      row.purpose === "empty-test" || estimatedMilligrams === null
        ? null
        : estimatedMilligrams / 1000,
    status,
    summary: testSummary(row, status),
    needsCheck: !checkedAt && status !== "reported" && status !== "sending",
    checkedAt: checkedAt?.toISOString() ?? null,
  };
}

export async function feedHistory(
  householdId: string,
  from: Date,
  to: Date,
  deviceId?: string,
) {
  const rows = await db
    .select()
    .from(manualFeeds)
    .where(
      and(
        eq(manualFeeds.householdId, householdId),
        deviceId ? eq(manualFeeds.deviceId, deviceId) : undefined,
        gte(manualFeeds.requestedAt, from),
        lt(manualFeeds.requestedAt, to),
      ),
    )
    .orderBy(desc(manualFeeds.requestedAt));
  return rows.map(receipt);
}

export async function householdReports(householdId: string) {
  const saved = await feedReports(
    await db.select().from(devices).where(eq(devices.householdId, householdId)),
  );
  const rows = await db
    .select({ feed: manualFeeds, name: devices.name })
    .from(manualFeeds)
    .innerJoin(
      devices,
      and(
        eq(devices.householdId, householdId),
        eq(devices.id, manualFeeds.deviceId),
      ),
    )
    .where(
      and(
        eq(manualFeeds.householdId, householdId),
        isNull(manualFeeds.checkedAt),
        ne(manualFeeds.status, "reported"),
      ),
    );
  const checks = rows.flatMap(({ feed, name }) => {
    const { needsCheck, deviceId, id, requestedAt, summary } = receipt(feed);
    return needsCheck ? [{ name, deviceId, id, requestedAt, summary }] : [];
  });
  return [...saved, ...checks];
}
