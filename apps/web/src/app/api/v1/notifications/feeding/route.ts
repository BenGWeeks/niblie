import { and, eq, or } from "drizzle-orm";
import { z } from "zod";
import { apiError, household, HttpError, sameOrigin } from "@/lib/access";
import { db } from "@/lib/db";
import { feedSubscriptions, userPreferences } from "@/lib/schema";
import { householdReports } from "@/lib/feed-history";
import { feedBanners } from "@/lib/feed-banners";
import { nextFailures } from "@/lib/feed-alerts";
import { notificationInput } from "@/lib/notification-preferences";
const privateResponse = { headers: { "Cache-Control": "private, no-store" } };

export async function GET(request: Request) {
  try {
    const ctx = await household(request.headers);
    const banners = await feedBanners(ctx);
    const ready = process.env.NIBLIE_PUSH_CONFIGURED === "true";
    let subscribed = false,
      registered = false;
    if (ready) {
      const [row] = await db
        .select({ settings: userPreferences.notificationSettings })
        .from(feedSubscriptions)
        .innerJoin(userPreferences, eq(userPreferences.userId, ctx.user.id))
        .where(
          and(
            eq(feedSubscriptions.sessionId, ctx.session.id),
            eq(feedSubscriptions.householdId, ctx.householdId),
          ),
        );
      registered = !!row;
      subscribed =
        !!row?.settings &&
        notificationInput.parse(JSON.parse(row.settings)).feedingProblem;
    }
    return Response.json(
      { ...banners, ready, subscribed, registered },
      privateResponse,
    );
  } catch (error) {
    return apiError(error);
  }
}

// Hiding an in-app banner never acknowledges a physical bowl check or
// changes anyone's phone notification subscription.
export async function PATCH(request: Request) {
  try {
    sameOrigin(request);
    const ctx = await household(request.headers);
    const change = z
      .object({
        alertId: z.string().regex(/^[a-f0-9]{64}$/),
        dismissed: z.boolean(),
      })
      .strict()
      .parse(await request.json().catch(() => null));
    return Response.json(await feedBanners(ctx, change), privateResponse);
  } catch (error) {
    return apiError(error);
  }
}

export async function PUT(request: Request) {
  try {
    sameOrigin(request);
    const ctx = await household(request.headers);
    if (process.env.NIBLIE_PUSH_CONFIGURED !== "true")
      throw new HttpError(
        503,
        "Phone alerts are not configured on this server.",
      );
    const { pushToken, preservePreferences } = z
      .object({
        preservePreferences: z.boolean().default(false),
        pushToken: z
          .string()
          .max(256)
          .regex(/^(?:ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]+\]$/),
      })
      .strict()
      .parse(await request.json());
    const now = new Date();
    const { seen } = nextFailures(
      await householdReports(ctx.householdId),
      {},
      now,
      now,
    );
    await db.transaction(async (tx) => {
      const [account] = await tx
        .select()
        .from(userPreferences)
        .where(eq(userPreferences.userId, ctx.user.id));
      const prefs = notificationInput.parse(
        JSON.parse(account?.notificationSettings ?? "{}"),
      );
      if (!preservePreferences || !account) {
        // Earlier clients register and enable feed warnings in one action.
        const notificationSettings = JSON.stringify(
          preservePreferences ? prefs : { ...prefs, feedingProblem: true },
        );
        await tx
          .insert(userPreferences)
          .values({ userId: ctx.user.id, notificationSettings })
          .onConflictDoUpdate({
            target: userPreferences.userId,
            set: { notificationSettings },
          });
      }
      await tx
        .delete(feedSubscriptions)
        .where(
          or(
            eq(feedSubscriptions.sessionId, ctx.session.id),
            eq(feedSubscriptions.pushToken, pushToken),
          ),
        );
      await tx.insert(feedSubscriptions).values({
        sessionId: ctx.session.id,
        householdId: ctx.householdId,
        pushToken,
        subscribedAt: now,
        seen: JSON.stringify(seen),
      });
    });
    return Response.json({ saved: true });
  } catch (error) {
    return apiError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    sameOrigin(request);
    const ctx = await household(request.headers);
    await db
      .delete(feedSubscriptions)
      .where(eq(feedSubscriptions.sessionId, ctx.session.id));
    return Response.json({ saved: true });
  } catch (error) {
    return apiError(error);
  }
}
