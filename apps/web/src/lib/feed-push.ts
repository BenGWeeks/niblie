import { and, eq, gt, isNull, or } from "drizzle-orm";
import { activityTarget } from "./notification-target";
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
import { activitySettings, matchedActivity } from "./activity-notifications";

export async function checkFeedAlerts(now = new Date(), send = fetch) {
  const subscriptions = await db
    .select({
      phone: feedSubscriptions,
      settings: userPreferences.notificationSettings,
      memberId: member.id,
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
  const activity = new Map<string, ReturnType<typeof matchedActivity>>();
  for (const { phone, settings, memberId } of subscriptions) {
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
      const clips =
        activity.get(memberId) ??
        activitySettings({ memberId, householdId: phone.householdId }).then(
          (choices) => matchedActivity(choices, now, 3_600_000),
        );
      activity.set(memberId, clips);
      const recent = (await clips).filter(
        (clip) => Date.parse(clip.startedAt) > +phone.subscribedAt,
      );
      const known = new Set<string>(JSON.parse(phone.activitySeen));
      const newActivity = recent.find(
        (clip) =>
          !known.has(clip.id) && !quietNow(prefs, new Date(clip.startedAt)),
      );
      const activitySeen = JSON.stringify(recent.map((clip) => clip.id));
      if (state === phone.seen && activitySeen === phone.activitySeen) continue;
      const samePhone = and(
        eq(feedSubscriptions.sessionId, phone.sessionId),
        eq(feedSubscriptions.pushToken, phone.pushToken),
      );
      // Claim once across overlapping workers before sending a lock-screen alert.
      const changed = await db
        .update(feedSubscriptions)
        .set({ seen: state, activitySeen })
        .where(
          and(
            samePhone,
            eq(feedSubscriptions.seen, phone.seen),
            eq(feedSubscriptions.activitySeen, phone.activitySeen),
            eq(feedSubscriptions.subscribedAt, phone.subscribedAt),
          ),
        )
        .returning({ id: feedSubscriptions.sessionId });
      const feeding =
        prefs.feedingProblem &&
        failures.some(
          (report) =>
            !quietNow(
              prefs,
              new Date(
                "requestedAt" in report
                  ? report.requestedAt
                  : report.capturedAt!,
              ),
            ),
        );
      if (!changed.length || (!feeding && !newActivity) || quietNow(prefs, now))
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
          title: !feeding
            ? "New activity in Niblie"
            : failures.some((f) => "requestedAt" in f)
              ? "Check a manual feed"
              : failures.some((f) => "output" in f)
                ? "Check a scheduled feed"
                : "Feed reported failed",
          sound: "default",
          body: feeding
            ? "Check the feeder and food supply. Open Niblie for details."
            : "A new moment matches your alerts. Open Niblie to review it.",
          channelId: "feeding",
          data: {
            screen: "notifications",
            ...(!feeding && newActivity
              ? { tap: activityTarget(memberId, newActivity.id) }
              : {}),
          },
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
      console.error(
        "Phone notification unavailable. Check Niblie for updates.",
      );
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
