import { z } from "zod";
import { apiError, household, sameOrigin } from "@/lib/access";
import {
  activitySettings,
  privateResponse,
} from "@/lib/activity-notifications";

const selection = z.array(z.string().min(1).max(128)).max(500);
const input = z.object({ petIds: selection, deviceIds: selection }).strict();

export async function GET(request: Request) {
  try {
    const ctx = await household(request.headers);
    return Response.json(
      (await activitySettings(ctx)).choices,
      privateResponse,
    );
  } catch (error) {
    return apiError(error);
  }
}

export async function PUT(request: Request) {
  try {
    sameOrigin(request);
    const ctx = await household(request.headers);
    const ids = input.parse(await request.json().catch(() => null));
    return Response.json(
      (await activitySettings(ctx, ids)).choices,
      privateResponse,
    );
  } catch (error) {
    return apiError(error);
  }
}
