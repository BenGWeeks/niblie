import { activityTarget } from "@/lib/notification-target";
import { apiError, household, HttpError } from "@/lib/access";
import {
  activitySettings,
  matchedActivity,
  privateResponse,
} from "@/lib/activity-notifications";

export async function GET(request: Request) {
  try {
    const ctx = await household(request.headers);
    const now = new Date();
    const tap = new URL(request.url).searchParams.get("tap");
    if (tap !== null && !/^[0-9a-f]{32}$/.test(tap))
      throw new HttpError(400, "Invalid notification.");
    const events = await matchedActivity(await activitySettings(ctx), now);
    if (tap !== null) {
      const event = events.find(
        (e) => activityTarget(ctx.memberId, e.id) === tap,
      );
      return Response.json(
        { now: +now, event: event ?? null },
        privateResponse,
      );
    }
    return Response.json({ events: events.slice(0, 20) }, privateResponse);
  } catch (error) {
    return apiError(error);
  }
}
