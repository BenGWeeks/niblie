import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import {
  apiError,
  household,
  HttpError,
  requireEditor,
  sameOrigin,
} from "@/lib/access";
import { db } from "@/lib/db";
import {
  devices,
  foods,
  foodCalibrations,
  deviceFoods,
  portionCalibrations,
} from "@/lib/schema";
async function access(request: Request, id: string) {
  const ctx = await household(request.headers);
  const [device] = await db
    .select()
    .from(devices)
    .where(and(eq(devices.id, id), eq(devices.householdId, ctx.householdId)));
  if (!device) throw new HttpError(404, "Device not found.");
  return ctx;
}
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const id = (await params).id;
    const ctx = await access(request, id);
    const history = await db
      .select()
      .from(deviceFoods)
      .where(
        and(
          eq(deviceFoods.deviceId, id),
          eq(deviceFoods.householdId, ctx.householdId),
        ),
      )
      .orderBy(desc(deviceFoods.startsAt));
    const portions = await db
      .select()
      .from(portionCalibrations)
      .where(
        and(
          eq(portionCalibrations.deviceId, id),
          eq(portionCalibrations.householdId, ctx.householdId),
        ),
      );
    return Response.json(
      { assignments: history, portionCalibrations: portions },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    return apiError(e);
  }
}
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    sameOrigin(request);
    const id = (await params).id;
    const ctx = await access(request, id);
    requireEditor(ctx.role);
    const data = z
      .object({
        foodId: z.uuid().nullable(),
        calibrationId: z.uuid().nullable(),
      })
      .strict()
      .parse(await request.json());
    if (!data.foodId && data.calibrationId)
      throw new HttpError(400, "Choose a food for the calibration.");
    if (data.foodId) {
      const [food] = await db
        .select()
        .from(foods)
        .where(
          and(
            eq(foods.id, data.foodId),
            eq(foods.householdId, ctx.householdId),
          ),
        );
      if (!food) throw new HttpError(404, "Food not found.");
    }
    if (data.calibrationId) {
      const [sample] = await db
        .select()
        .from(foodCalibrations)
        .where(
          and(
            eq(foodCalibrations.id, data.calibrationId),
            eq(foodCalibrations.foodId, data.foodId!),
            eq(foodCalibrations.householdId, ctx.householdId),
          ),
        );
      if (!sample)
        throw new HttpError(404, "Calibration not found for this food.");
    }
    const now = new Date();
    await db.transaction(async (tx) => {
      await tx
        .update(deviceFoods)
        .set({ endsAt: now })
        .where(
          and(
            eq(deviceFoods.deviceId, id),
            eq(deviceFoods.householdId, ctx.householdId),
            isNull(deviceFoods.endsAt),
          ),
        );
      if (data.foodId) {
        const [portion] = await tx
          .select({ id: portionCalibrations.id })
          .from(portionCalibrations)
          .where(
            and(
              eq(portionCalibrations.householdId, ctx.householdId),
              eq(portionCalibrations.deviceId, id),
              eq(portionCalibrations.foodId, data.foodId),
            ),
          )
          .orderBy(
            desc(portionCalibrations.createdAt),
            desc(portionCalibrations.id),
          )
          .limit(1);
        await tx.insert(deviceFoods).values({
          portionCalibrationId: portion?.id ?? null,
          id: crypto.randomUUID(),
          householdId: ctx.householdId,
          deviceId: id,
          foodId: data.foodId,
          calibrationId: data.calibrationId,
          startsAt: now,
          endsAt: null,
          addedBy: ctx.user.id,
        });
      }
    });
    return Response.json({ saved: true });
  } catch (e) {
    return apiError(e);
  }
}
