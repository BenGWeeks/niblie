import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import {
  apiError,
  household,
  requireEditor,
  sameOrigin,
  HttpError,
} from "@/lib/access";
import { db, saveOnContention } from "@/lib/db";
import { foods, foodCalibrations, foodPhotos } from "@/lib/schema";
export async function GET(request: Request) {
  try {
    const ctx = await household(request.headers);
    const items = await db
      .select()
      .from(foods)
      .where(eq(foods.householdId, ctx.householdId));
    const samples = await db
      .select()
      .from(foodCalibrations)
      .where(eq(foodCalibrations.householdId, ctx.householdId))
      .orderBy(desc(foodCalibrations.createdAt));
    const photos = await db
      .select({
        id: foodPhotos.id,
        foodId: foodPhotos.foodId,
        role: foodPhotos.role,
      })
      .from(foodPhotos)
      .where(eq(foodPhotos.householdId, ctx.householdId))
      .orderBy(desc(foodPhotos.createdAt));
    return Response.json(
      {
        foods: items.map((food) => ({
          ...food,
          photos: photos.filter((p) => p.foodId === food.id),
          calibrations: samples
            .filter((s) => s.foodId === food.id)
            .map((s) => ({
              ...s,
              sampleGrams: s.sampleMilligrams / 1000,
              gramsPerPiece: s.sampleMilligrams / 1000 / s.samplePieces,
            })),
        })),
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    return apiError(e);
  }
}
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const ctx = await household(request.headers);
    requireEditor(ctx.role);
    const data = z
      .object({
        name: z.string().trim().min(1).max(100),
        brand: z.string().trim().max(100).optional(),
        sampleGrams: z.number().min(0.001).max(2000).optional(),
        samplePieces: z.number().int().positive().max(100000).optional(),
      })
      .strict()
      .parse(await request.json());
    if ((data.sampleGrams === undefined) !== (data.samplePieces === undefined))
      throw new HttpError(400, "Provide both sample weight and biscuit count.");
    const food = {
      id: crypto.randomUUID(),
      householdId: ctx.householdId,
      name: data.name,
      brand: data.brand ?? null,
      createdAt: new Date(),
    };
    const sample =
      data.sampleGrams !== undefined && data.samplePieces !== undefined
        ? {
            id: crypto.randomUUID(),
            householdId: ctx.householdId,
            foodId: food.id,
            sampleMilligrams: Math.round(data.sampleGrams * 1000),
            samplePieces: data.samplePieces,
            addedBy: ctx.user.id,
            createdAt: new Date(),
          }
        : null;
    if (sample && sample.sampleMilligrams < 1)
      throw new HttpError(400, "Sample weight must be at least 0.001 g.");
    // A cleanup worker can briefly hold the SQLite write lock. Keep both
    // IDs stable and retry only the atomic write, never the HTTP request.
    await saveOnContention((writer) =>
      writer.transaction(async (tx) => {
        await tx.insert(foods).values(food);
        if (sample) await tx.insert(foodCalibrations).values(sample);
      }),
    );
    return Response.json(
      { foodId: food.id, calibrationId: sample?.id ?? null },
      { status: 201 },
    );
  } catch (e) {
    return apiError(e);
  }
}
