import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { apiError, household } from "@/lib/access";
import {
  activitySettings,
  following,
  matchedActivity,
  privateResponse,
} from "@/lib/activity-notifications";
import { activityTarget } from "@/lib/notification-target";
import { db } from "@/lib/db";
import { nextFailures, quietNow } from "@/lib/feed-alerts";
import { feedBanners } from "@/lib/feed-banners";
import { notificationInput } from "@/lib/notification-preferences";
import { userPreferences } from "@/lib/schema";

function opaque(...fields: string[]) {
  return createHash("sha256")
    .update(JSON.stringify(fields))
    .digest("hex")
    .slice(0, 32);
}

// Local checks are opt-in on each phone. No names, media, session credentials
// or household identifiers are needed by the background task.
export async function GET(request: Request) {
  try {
    const ctx = await household(request.headers);
    const now = new Date();
    const scope = opaque("phone", ctx.session.id, ctx.memberId);
    const [settings, [stored]] = await Promise.all([
      activitySettings(ctx),
      db
        .select({ data: userPreferences.notificationSettings })
        .from(userPreferences)
        .where(eq(userPreferences.userId, ctx.user.id)),
    ]);
    const prefs = notificationInput.parse(JSON.parse(stored?.data ?? "{}"));
    const enabled =
      process.env.NIBLIE_PUSH_CONFIGURED !== "true" &&
      (following(settings) || prefs.feedingProblem);
    const quiet = quietNow(prefs, now);
    const state = { scope, now: now.getTime(), enabled, quiet };
    if (!enabled || quiet)
      return Response.json({ ...state, events: [] }, privateResponse);

    const hour = 3_600_000;
    const [activity, banners] = await Promise.all([
      matchedActivity(settings, now, hour),
      prefs.feedingProblem ? feedBanners(ctx) : null,
    ]);
    const failures = banners
      ? nextFailures(
          [...banners.alerts, ...banners.checks],
          {},
          new Date(+now - hour),
          now,
        ).failures
      : [];
    const events = [
      ...failures.map((report) => {
        const manual = "requestedAt" in report;
        const at = Date.parse(manual ? report.requestedAt : report.capturedAt!);
        return {
          at,
          kind: "feeding",
          id: opaque(
            "feeding",
            report.deviceId,
            manual ? report.id : report.output ? String(at) : report.time,
          ),
        };
      }),
      ...activity.map((clip) => ({
        at: Date.parse(clip.startedAt),
        kind: "activity",
        id: opaque("activity", clip.id),
        tap: activityTarget(ctx.memberId, clip.id),
      })),
    ].filter((event) => !quietNow(prefs, new Date(event.at)));
    // Reserve room for feed warnings even on a very busy camera.
    return Response.json(
      { ...state, events: events.slice(0, 24) },
      privateResponse,
    );
  } catch (error) {
    return apiError(error);
  }
}
