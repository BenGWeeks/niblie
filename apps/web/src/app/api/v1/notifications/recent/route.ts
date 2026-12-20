import { apiError, household } from "@/lib/access";
import {
  activitySettings,
  matchedActivity,
  privateResponse,
} from "@/lib/activity-notifications";

export async function GET(request: Request) {
  try {
    const ctx = await household(request.headers);
    const events = await matchedActivity(
      await activitySettings(ctx),
      new Date(),
    );
    return Response.json({ events: events.slice(0, 20) }, privateResponse);
  } catch (error) {
    return apiError(error);
  }
}
