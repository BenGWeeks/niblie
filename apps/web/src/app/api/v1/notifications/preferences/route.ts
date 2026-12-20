import { eq } from "drizzle-orm";
import { apiError, identity, sameOrigin } from "@/lib/access";
import { db } from "@/lib/db";
import { userPreferences } from "@/lib/schema";
import { notificationInput } from "@/lib/notification-preferences";
export async function GET(request: Request) {
  try {
    const ctx = await identity(request.headers);
    const [row] = await db
      .select()
      .from(userPreferences)
      .where(eq(userPreferences.userId, ctx.user.id));
    return Response.json(
      {
        preferences: notificationInput.parse(
          row?.notificationSettings ? JSON.parse(row.notificationSettings) : {},
        ),
        deliveryReady: process.env.NIBLIE_PUSH_CONFIGURED === "true",
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    return apiError(e);
  }
}
export async function PUT(request: Request) {
  try {
    sameOrigin(request);
    const ctx = await identity(request.headers);
    const preferences = notificationInput.parse(await request.json());
    const settings = JSON.stringify(preferences);
    await db
      .insert(userPreferences)
      .values({ userId: ctx.user.id, notificationSettings: settings })
      .onConflictDoUpdate({
        target: userPreferences.userId,
        set: { notificationSettings: settings },
      });
    return Response.json({ saved: true });
  } catch (e) {
    return apiError(e);
  }
}
