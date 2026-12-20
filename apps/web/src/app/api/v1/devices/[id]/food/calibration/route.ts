import { and, eq, isNull } from "drizzle-orm";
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
  deviceFoods,
  foodCalibrations,
  portionCalibrations,
} from "@/lib/schema";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    sameOrigin(request);
    const ctx = await household(request.headers);
    requireEditor(ctx.role);
    const id = (await params).id;
    const [device] = await db
      .select({ id: devices.id })
      .from(devices)
      .where(and(eq(devices.id, id), eq(devices.householdId, ctx.householdId)));
    if (!device) throw new HttpError(404, "Device not found.");
    const data = z
      .object({
        foodId: z.uuid(),
        sampleGrams: z.number().min(0.001).max(2000).optional(),
        samplePieces: z.number().int().min(1).max(100000).optional(),
        portionCount: z.number().int().min(1).max(100).optional(),
        portionPieces: z.number().int().min(1).max(100000).optional(),
        portionGrams: z.number().min(0.001).max(10000).optional(),
        notes: z.string().trim().max(1000).optional(),
      })
      .strict()
      .parse(await request.json());
    if ((data.sampleGrams === undefined) !== (data.samplePieces === undefined))
      throw new HttpError(400, "Weigh and count the same biscuit sample.");
    if (
      data.portionCount === undefined &&
      (data.portionPieces !== undefined || data.portionGrams !== undefined)
    )
      throw new HttpError(400, "Enter how many portions you measured.");
    if (
      data.portionCount !== undefined &&
      data.portionPieces === undefined &&
      data.portionGrams === undefined
    )
      throw new HttpError(400, "Count or weigh the dispensed sample.");
    if (data.sampleGrams === undefined && data.portionCount === undefined)
      throw new HttpError(400, "Add a biscuit or portion sample.");
    await db.transaction(async (tx) => {
      const scope = and(
        eq(deviceFoods.deviceId, id),
        eq(deviceFoods.householdId, ctx.householdId),
        isNull(deviceFoods.endsAt),
      );
      const [current] = await tx.select().from(deviceFoods).where(scope);
      if (!current || current.foodId !== data.foodId)
        throw new HttpError(
          409,
          "The food in this feeder changed. Refresh and try again.",
        );
      const now = new Date();
      let calibrationId = current.calibrationId,
        portionCalibrationId = current.portionCalibrationId;
      if (data.sampleGrams !== undefined) {
        calibrationId = crypto.randomUUID();
        await tx.insert(foodCalibrations).values({
          id: calibrationId,
          foodId: data.foodId,
          householdId: ctx.householdId,
          sampleMilligrams: Math.round(data.sampleGrams * 1000),
          samplePieces: data.samplePieces!,
          addedBy: ctx.user.id,
          createdAt: now,
        });
      }
      if (data.portionCount !== undefined) {
        portionCalibrationId = crypto.randomUUID();
        await tx.insert(portionCalibrations).values({
          id: portionCalibrationId,
          deviceId: id,
          foodId: data.foodId,
          householdId: ctx.householdId,
          samplePortions: data.portionCount,
          samplePieces: data.portionPieces ?? null,
          sampleMilligrams:
            data.portionGrams === undefined
              ? null
              : Math.round(data.portionGrams * 1000),
          notes: data.notes ?? null,
          addedBy: ctx.user.id,
          createdAt: now,
        });
      }
      await tx.update(deviceFoods).set({ endsAt: now }).where(scope);
      await tx.insert(deviceFoods).values({
        ...current,
        id: crypto.randomUUID(),
        calibrationId,
        portionCalibrationId,
        startsAt: now,
        endsAt: null,
        addedBy: ctx.user.id,
      });
    });
    return Response.json({ saved: true }, { status: 201 });
  } catch (e) {
    return apiError(e);
  }
}
