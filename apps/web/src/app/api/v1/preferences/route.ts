import { eq } from "drizzle-orm";
import { apiError, identity, sameOrigin } from "@/lib/access";
import { db } from "@/lib/db";
import { userPreferences } from "@/lib/schema";
import { displayInput } from "@/lib/display-preferences";
export async function GET(request: Request) {
  try {
    const ctx = await identity(request.headers);
    const [row] = await db
      .select({ display: userPreferences.displaySettings })
      .from(userPreferences)
      .where(eq(userPreferences.userId, ctx.user.id));
    return Response.json(
      {
        preferences: displayInput.parse(
          row?.display ? JSON.parse(row.display) : {},
        ),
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
    const preferences = displayInput.parse(await request.json());
    const value = JSON.stringify(preferences);
    await db
      .insert(userPreferences)
      .values({ userId: ctx.user.id, displaySettings: value })
      .onConflictDoUpdate({
        target: userPreferences.userId,
        set: { displaySettings: value },
      });
    return Response.json({ saved: true });
  } catch (e) {
    return apiError(e);
  }
}
