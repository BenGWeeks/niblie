import { readDeviceDetails } from "@/lib/device-details";
import { feedReports } from "@/lib/scheduled-feeds";
import { isIP } from "node:net";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import {
  apiError,
  household,
  HttpError,
  requireAdmin,
  sameOrigin,
} from "@/lib/access";
import { db } from "@/lib/db";
import { devices, pets, recordings } from "@/lib/schema";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await household(request.headers);
    const [device] = await db
      .select()
      .from(devices)
      .where(
        and(
          eq(devices.id, (await params).id),
          eq(devices.householdId, ctx.householdId),
        ),
      );
    if (!device) throw new HttpError(404, "Device not found.");
    const canManage = ctx.role
      .split(",")
      .some((r) => r === "owner" || r === "admin");
    const lookup = await readDeviceDetails();
    const detail = lookup(device.id);
    const [latestFeed] = await feedReports([device], lookup);
    return Response.json(
      {
        device,
        canManage,
        details: {
          firmware: detail.firmware ?? null,
          hardwareVersion: detail.hardwareVersion ?? null,
          capturedAt: detail.capturedAt ?? null,
          online: detail.online ?? null,
          nextFeedingTime: detail.nextFeedingTime ?? null,
          nextFeedingQuantity: detail.nextFeedingQuantity ?? null,
          portionUnit: detail.portionUnit ?? null,
          feedingPlans: detail.feedingPlans ?? [],
          scheduleSource: detail.scheduleSource ?? null,
          latestFeed: latestFeed ?? null,
          ...(canManage && detail.ip && isIP(detail.ip)
            ? { ip: detail.ip }
            : {}),
        },
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    return apiError(e);
  }
}
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    sameOrigin(request);
    const ctx = await household(request.headers);
    requireAdmin(ctx.role);
    const id = (await params).id;
    const [device] = await db
      .select()
      .from(devices)
      .where(and(eq(devices.id, id), eq(devices.householdId, ctx.householdId)));
    if (!device) throw new HttpError(404, "Device not found.");
    const data = z
      .object({
        name: z.string().trim().min(1).max(100).optional(),
        location: z.string().trim().max(120).optional(),
        recordSightings: z.boolean().optional(),
        recordMotion: z.boolean().optional(),
        routineRule: z
          .object({
            minutes: z.union([z.literal(15), z.literal(30), z.literal(60)]),
            petIds: z.array(z.uuid()).min(1).max(100),
          })
          .strict()
          .nullable()
          .optional(),
      })
      .strict()
      .refine((value) => Object.keys(value).length > 0)
      .parse(await request.json());
    const recordingChange =
      data.routineRule !== undefined ||
      data.recordSightings !== undefined ||
      data.recordMotion !== undefined;
    if (
      recordingChange &&
      (!device.homeAssistantEntityId || device.kind !== "camera")
    )
      throw new HttpError(400, "Only available for Home Assistant cameras.");
    if (data.recordMotion && !data.recordSightings)
      throw new HttpError(
        400,
        "Enable animal sightings before saving other motion.",
      );
    if (data.routineRule) {
      if (!(data.recordSightings ?? device.recordSightings))
        throw new HttpError(400, "Enable sightings first.");
      const allowed = new Set(
        (
          await db
            .select({ id: pets.id })
            .from(pets)
            .where(eq(pets.householdId, ctx.householdId))
        ).map((p) => p.id),
      );
      if (data.routineRule.petIds.some((id) => !allowed.has(id)))
        throw new HttpError(400, "Choose animals in this household.");
    }
    const save = db
      .update(devices)
      .set({
        ...data,
        ...(recordingChange &&
        ((data.recordSightings !== undefined &&
          data.recordSightings !== device.recordSightings) ||
          (data.recordMotion !== undefined &&
            data.recordMotion !== device.recordMotion))
          ? { replayAfter: data.recordSightings === false ? null : new Date() }
          : {}),
        ...(data.recordSightings === false
          ? { lastDetectionCheck: null, recordMotion: false, routineRule: null }
          : {}),
      })
      .where(and(eq(devices.id, id), eq(devices.householdId, ctx.householdId)));
    const reset =
      data.recordSightings === false ||
      (data.routineRule !== undefined &&
        JSON.stringify(data.routineRule) !==
          JSON.stringify(device.routineRule));
    if (reset) {
      await db.batch([
        save,
        db
          .update(recordings)
          .set({ routineRule: null, routineMatch: false })
          .where(
            and(
              eq(recordings.householdId, ctx.householdId),
              eq(recordings.deviceId, id),
            ),
          ),
      ]);
    } else await save;
    return Response.json({ saved: true });
  } catch (e) {
    return apiError(e);
  }
}
