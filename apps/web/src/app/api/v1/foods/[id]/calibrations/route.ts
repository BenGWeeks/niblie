import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { apiError, requireEditor, sameOrigin } from "@/lib/access";
import { foodAccess } from "@/lib/food-access";
import { db } from "@/lib/db";
import { deviceFoods, foodCalibrations } from "@/lib/schema";
type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, { params }: Context) {
  try {
    const { food, ctx } = await foodAccess(request, (await params).id);
    const rows = await db
      .select()
      .from(foodCalibrations)
      .where(
        and(
          eq(foodCalibrations.foodId, food.id),
          eq(foodCalibrations.householdId, ctx.householdId),
        ),
      )
      .orderBy(desc(foodCalibrations.createdAt));
    return Response.json(
      {
        calibrations: rows.map((c) => ({
          id: c.id,
          sampleGrams: c.sampleMilligrams / 1000,
          samplePieces: c.samplePieces,
          gramsPerPiece: c.sampleMilligrams / 1000 / c.samplePieces,
          createdAt: c.createdAt,
        })),
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    return apiError(e);
  }
}
export async function POST(request: Request, { params }: Context) {
  try {
    sameOrigin(request);
    const { food, ctx } = await foodAccess(request, (await params).id);
    requireEditor(ctx.role);
    const data = z
      .object({
        sampleGrams: z.number().min(0.001).max(2000),
        samplePieces: z.number().int().min(1).max(100000),
      })
      .strict()
      .parse(await request.json());
    const id = crypto.randomUUID(),
      now = new Date();
    await db.transaction(async (tx) => {
      await tx.insert(foodCalibrations).values({
        id,
        foodId: food.id,
        householdId: ctx.householdId,
        sampleMilligrams: Math.round(data.sampleGrams * 1000),
        samplePieces: data.samplePieces,
        addedBy: ctx.user.id,
        createdAt: now,
      });
      const scope = and(
        eq(deviceFoods.householdId, ctx.householdId),
        eq(deviceFoods.foodId, food.id),
        isNull(deviceFoods.endsAt),
      );
      const current = await tx.select().from(deviceFoods).where(scope);
      if (current.length) {
        await tx.update(deviceFoods).set({ endsAt: now }).where(scope);
        await tx.insert(deviceFoods).values(
          current.map((c) => ({
            ...c,
            id: crypto.randomUUID(),
            calibrationId: id,
            startsAt: now,
            endsAt: null,
            addedBy: ctx.user.id,
          })),
        );
      }
    });
    return Response.json({ id, saved: true }, { status: 201 });
  } catch (e) {
    return apiError(e);
  }
}
