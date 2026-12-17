import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { devices, telemetry } from "@/lib/schema";
import { apiError, HttpError } from "@/lib/access";
import { requireBridgeKey } from "@/lib/bridge-auth";
export async function POST(request: Request) {
  try {
    requireBridgeKey(request);
    const data = z
      .object({
        deviceId: z.string().uuid(),
        capturedAt: z.iso.datetime(),
        day: z.iso.date(),
        source: z.literal("petlibro-cloud"),
        online: z.boolean().nullable(),
        waterPercent: z.number().int().min(0).max(100).nullable(),
        todayWaterMl: z.number().int().min(0).max(100000).nullable(),
        todayDrinkCount: z.number().int().min(0).max(100000).nullable(),
      })
      .parse(await request.json());
    const [device] = await db
      .select()
      .from(devices)
      .where(eq(devices.id, data.deviceId));
    if (!device || !device.enabled || device.kind !== "fountain")
      throw new HttpError(404, "Fountain not found.");
    const capturedAt = new Date(data.capturedAt);
    if (capturedAt.getTime() > Date.now() + 300000)
      throw new HttpError(400, "Invalid reading time.");
    await db
      .insert(telemetry)
      .values({
        ...data,
        capturedAt,
        id: randomUUID(),
        householdId: device.householdId,
      });
    return Response.json({ saved: true }, { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}
