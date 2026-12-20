import { z } from "zod";
import {
  apiError,
  household,
  HttpError,
  requireAdmin,
  sameOrigin,
} from "@/lib/access";
import {
  confirmFeed,
  feedControls,
  markChecked,
  reviewFeed,
} from "@/lib/feed-requests";

type Context = { params: Promise<{ id: string }> };
const portions = z.number().int().min(1).max(10);
const input = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("review"), portions }),
  z.strictObject({
    action: z.literal("confirm"),
    id: z.uuid(),
    portions,
    expires: z.number().int().positive(),
    proof: z.string().regex(/^[a-f0-9]{64}$/),
  }),
  z.strictObject({
    action: z.literal("checked"),
    id: z.uuid(),
    bowlChecked: z.literal(true),
  }),
]);

async function actor(request: Request, context: Context) {
  const ctx = await household(request.headers);
  requireAdmin(ctx.role);
  return {
    householdId: ctx.householdId,
    deviceId: (await context.params).id,
    userId: ctx.user.id,
    sessionId: ctx.session.id,
  };
}
const headers = { "Cache-Control": "private, no-store" };
export async function GET(request: Request, context: Context) {
  try {
    return Response.json(await feedControls(await actor(request, context)), {
      headers,
    });
  } catch (error) {
    return apiError(error);
  }
}
export async function POST(request: Request, context: Context) {
  try {
    sameOrigin(request);
    const target = await actor(request, context);
    if (
      request.headers
        .get("content-type")
        ?.split(";")[0]
        .trim()
        .toLowerCase() !== "application/json"
    )
      throw new HttpError(415, "Send a JSON request.");
    const data = input.parse(await request.json().catch(() => null));
    if (data.action === "review")
      return Response.json(await reviewFeed(target, data.portions), {
        headers,
      });
    const result =
      data.action === "confirm"
        ? await confirmFeed(target, data)
        : await markChecked(target, data.id);
    return Response.json(result, { headers });
  } catch (error) {
    return apiError(error);
  }
}
