import { and, eq, gt, isNull, or } from "drizzle-orm";
import { db } from "./db";
import {
  feedSubscriptions,
  member,
  session,
  user,
  userPreferences,
} from "./schema";
import { householdReports } from "./feed-history";
import { nextFailures, quietNow } from "./feed-alerts";
import { notificationInput } from "./notification-preferences";

export async function checkFeedAlerts(now = new Date(), send = fetch) {
  const subscriptions = await db
    .select({
      phone: feedSubscriptions,
      settings: userPreferences.notificationSettings,
    })
    .from(feedSubscriptions)
    .innerJoin(session, eq(session.id, feedSubscriptions.sessionId))
    .innerJoin(user, eq(user.id, session.userId))
    .innerJoin(userPreferences, eq(userPreferences.userId, user.id))
    .innerJoin(
      member,
      and(
        eq(member.userId, user.id),
        eq(member.organizationId, feedSubscriptions.householdId),
      ),
    )
    .where(
      and(
        gt(session.expiresAt, now),
        eq(user.twoFactorEnabled, true),
        or(
          isNull(session.activeOrganizationId),
          eq(session.activeOrganizationId, feedSubscriptions.householdId),
        ),
      ),
    );

  // Fetch the device report once per household even when several people
  // are subscribed. Each phone keeps independent preferences and deduplication.
  const snapshots = new Map<string, ReturnType<typeof householdReports>>();
  for (const { phone, settings } of subscriptions) {
    try {
      const prefs = notificationInput.parse(JSON.parse(settings ?? "{}"));
      const current =
        snapshots.get(phone.householdId) ?? householdReports(phone.householdId);
      snapshots.set(phone.householdId, current);
      const reports = await current;
      const { seen, failures } = nextFailures(
        reports,
        JSON.parse(phone.seen),
        phone.subscribedAt,
        now,
      );
      const state = JSON.stringify(seen);
      if (state === phone.seen) continue;
      const samePhone = and(
        eq(feedSubscriptions.sessionId, phone.sessionId),
        eq(feedSubscriptions.pushToken, phone.pushToken),
      );
      // Claim once across overlapping workers before sending a lock-screen alert.
      const changed = await db
        .update(feedSubscriptions)
        .set({ seen: state })
        .where(and(samePhone, eq(feedSubscriptions.seen, phone.seen)))
        .returning({ id: feedSubscriptions.sessionId });
      if (
        !changed.length ||
        !failures.length ||
        !prefs.feedingProblem ||
        quietNow(prefs, now)
      )
        continue;
      const access = process.env.EXPO_ACCESS_TOKEN;
      const response = await send("https://exp.host/--/api/v2/push/send", {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(10000),
        headers: {
          "Content-Type": "application/json",
          ...(access ? { Authorization: "Bearer " + access } : {}),
        },
        body: JSON.stringify({
          to: phone.pushToken,
          title: failures.some((f) => "requestedAt" in f)
            ? "Check a manual feed"
            : failures.some((f) => "output" in f)
              ? "Check a scheduled feed"
              : "Feed reported failed",
          sound: "default",
          body: "Check the feeder and food supply. Open Niblie for details.",
          channelId: "feeding",
          ttl: 3600,
        }),
      });
      if (!response.ok) throw Error();
      const { data } = await response.json();
      const ticket = Array.isArray(data) ? data[0] : data;
      if (ticket?.details?.error === "DeviceNotRegistered")
        await db.delete(feedSubscriptions).where(samePhone);
      else if (ticket?.status !== "ok") throw Error();
    } catch {
      console.error("Feeding notification unavailable. Check the Home alert.");
    }
  }
}

export function startFeedAlerts() {
  const state = globalThis as typeof globalThis & {
    feedCheck?: NodeJS.Timeout;
  };
  if (state.feedCheck || process.env.NIBLIE_PUSH_CONFIGURED !== "true") return;
  const run = () =>
    void checkFeedAlerts().catch(() =>
      console.error("Could not check feeding alerts."),
    );
  state.feedCheck = setInterval(run, 60000);
  state.feedCheck.unref();
}
