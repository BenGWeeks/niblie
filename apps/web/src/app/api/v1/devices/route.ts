import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { apiError, household, requireAdmin, sameOrigin } from "@/lib/access";
import { db } from "@/lib/db";
import { devices } from "@/lib/schema";
import { supportsLocalFeeding, feederControlNote } from "@/lib/manual-feed";
import { requireCameraBinding } from "@/lib/camera-binding";
import {
  cameraEntity,
  homeAssistantCameras,
  homeAssistantConnection,
} from "@/lib/home-assistant";
import { HttpError } from "@/lib/access";
export async function GET(request: Request) {
  try {
    const { householdId } = await household(request.headers);
    const rows = await db
      .select()
      .from(devices)
      .where(eq(devices.householdId, householdId));
    // Model support only. Readiness and permission are checked separately
    // at the authenticated dispensing endpoint for every request.
    return Response.json(
      {
        devices: rows.map((device) =>
          device.kind.includes("feeder")
            ? {
                ...device,
                localFeeding: {
                  supported: supportsLocalFeeding(device),
                  note: feederControlNote(device),
                },
              }
            : device,
        ),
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
    const { householdId, role } = await household(request.headers);
    requireAdmin(role);
    const data = z
      .object({
        name: z.string().trim().min(1).max(100),
        kind: z.enum(["camera-feeder", "feeder", "fountain", "camera"]),
        model: z.string().max(80).optional(),
        location: z.string().max(100).optional(),
        recordSightings: z.boolean().default(false),
        recordMotion: z.boolean().default(false),
        homeAssistantEntityId: cameraEntity.optional(),
        streamKey: z.preprocess(
          (v) => (v === "" ? undefined : v),
          z
            .string()
            .regex(/^[a-zA-Z0-9_-]{1,80}$/)
            .optional(),
        ),
      })
      .parse(await request.json());
    if (data.streamKey) requireCameraBinding(data.streamKey, householdId);
    if (data.recordSightings && !data.homeAssistantEntityId)
      throw new HttpError(
        400,
        "Choose a Home Assistant camera for sighting capture.",
      );
    if (data.recordMotion && !data.recordSightings)
      throw new HttpError(
        400,
        "Enable animal sightings before saving other motion.",
      );
    let recordedPreview = false;
    if (data.homeAssistantEntityId) {
      if (data.streamKey || data.kind !== "camera")
        throw new HttpError(400, "Choose one camera connection.");
      const cameras = await homeAssistantCameras(
        await homeAssistantConnection(householdId),
      );
      const selected = cameras.find(
        (c) => c.entityId === data.homeAssistantEntityId,
      );
      if (!selected)
        throw new HttpError(404, "Home Assistant camera not found.");
      recordedPreview = selected.recordedPreview;
      const all = await db
        .select({ id: devices.id, entity: devices.homeAssistantEntityId })
        .from(devices)
        .where(eq(devices.householdId, householdId));
      if (all.some((d) => d.entity === data.homeAssistantEntityId))
        throw new HttpError(
          409,
          "This camera is already added to your household.",
        );
    }
    const device = {
      ...data,
      recordedPreview,
      replayAfter: data.recordSightings ? new Date() : null,
      id: randomUUID(),
      householdId,
      enabled: true,
      createdAt: new Date(),
    };
    const inserted = await db
      .insert(devices)
      .values(device)
      .onConflictDoNothing()
      .returning({ id: devices.id });
    if (!inserted.length)
      throw new HttpError(409, "This device or camera is already added.");
    return Response.json({ device }, { status: 201 });
  } catch (e) {
    return apiError(e);
  }
}
