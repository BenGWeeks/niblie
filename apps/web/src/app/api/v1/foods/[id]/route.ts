import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { apiError, requireEditor, sameOrigin } from "@/lib/access";
import { foodAccess } from "@/lib/food-access";
import { db } from "@/lib/db";
import { foods, foodPhotos } from "@/lib/schema";
import { nutritionInput } from "@/lib/food-nutrition";
type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, { params }: Context) {
  try {
    const { food, ctx } = await foodAccess(request, (await params).id);
    const photos = await db
      .select({
        id: foodPhotos.id,
        role: foodPhotos.role,
        createdAt: foodPhotos.createdAt,
      })
      .from(foodPhotos)
      .where(
        and(
          eq(foodPhotos.foodId, food.id),
          eq(foodPhotos.householdId, ctx.householdId),
        ),
      )
      .orderBy(desc(foodPhotos.createdAt));
    return Response.json(
      {
        food,
        photos,
        canEdit: ctx.role
          .split(",")
          .some((r) => ["owner", "admin", "editor"].includes(r)),
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    return apiError(e);
  }
}
export async function PATCH(request: Request, { params }: Context) {
  try {
    sameOrigin(request);
    const { food, ctx } = await foodAccess(request, (await params).id);
    requireEditor(ctx.role);
    const data = z
      .object({
        name: z.string().trim().min(1).max(100).optional(),
        brand: z.string().trim().max(100).nullable().optional(),
        flavour: z.string().trim().max(120).nullable().optional(),
        nutrition: nutritionInput.optional(),
      })
      .strict()
      .refine(
        (data) => Object.values(data).some((value) => value !== undefined),
        "Provide at least one food field to update.",
      )
      .parse(await request.json());
    await db.update(foods).set(data).where(eq(foods.id, food.id));
    return Response.json({ saved: true });
  } catch (e) {
    return apiError(e);
  }
}
