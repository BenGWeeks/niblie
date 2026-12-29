import { randomUUID } from "node:crypto";
import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import { eq } from "drizzle-orm";
import { cameraKinds } from "@/lib/camera-events";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireBridge } from "@/lib/bridge-access";
import { devices, recordings, homeAssistantConnections } from "@/lib/schema";
import { apiError, HttpError } from "@/lib/access";
export async function POST(request: Request) {
  try {
    requireBridge(request);
    const { homeAssistantSighting, replay, ...data } = z
      .object({
        deviceId: z.string().uuid(),
        homeAssistantSighting: z.literal(true).optional(),
        replay: z.literal(true).optional(),
        filename: z.string().regex(/^[a-zA-Z0-9_-]+\.mp4$/),
        cameraEvents: z
          .array(z.enum(cameraKinds))
          .max(cameraKinds.length)
          .transform((k) => [...new Set(k)])
          .optional(),
        startedAt: z.iso.datetime(),
        durationSeconds: z.number().int().min(1).max(86400),
        source: z.enum([
          "local-camera",
          "motion-camera",
          "animal-camera",
          "sd-import",
        ]),
      })
      .parse(await request.json());
    const file = await stat(
      /* turbopackIgnore: true */ resolve(
        process.env.RECORDINGS_DIR ?? "./data/recordings",
        data.filename,
      ),
    ).catch(() => null);
    const id = randomUUID();
    // A preference can change while frames are being analysed or encoded.
    // Authorise against the current device in the same transaction as the insert.
    await db.transaction(async (tx) => {
      const [device] = await tx
        .select({
          householdId: devices.householdId,
          enabled: devices.enabled,
          kind: devices.kind,
          entity: devices.homeAssistantEntityId,
          sightings: devices.recordSightings,
          recorded: devices.recordedPreview,
          after: devices.replayAfter,
          motion: devices.recordMotion,
          routineRule: devices.routineRule,
          connection: homeAssistantConnections.householdId,
        })
        .from(devices)
        .leftJoin(
          homeAssistantConnections,
          eq(devices.householdId, homeAssistantConnections.householdId),
        )
        .where(eq(devices.id, data.deviceId));
      if (!device?.enabled) throw new HttpError(404, "Device not found.");
      if (!device.kind.includes("camera"))
        throw new HttpError(400, "Recordings require a camera device.");
      if (
        data.cameraEvents?.length &&
        (!homeAssistantSighting || !device.motion)
      )
        throw new HttpError(409, "Camera event recording is disabled.");
      if (homeAssistantSighting || device.entity !== null) {
        const permitted =
          data.source === "animal-camera" ||
          (data.source === "motion-camera" && device.motion);
        if (
          device.kind !== "camera" ||
          !device.entity ||
          !device.connection ||
          !device.sightings ||
          !permitted
        )
          throw new HttpError(
            409,
            "Sighting capture is disabled for this camera or event type.",
          );
      }
      if (
        homeAssistantSighting &&
        !device.recorded &&
        device.after &&
        Date.parse(data.startedAt) < +device.after
      )
        throw new HttpError(409, "Camera recording preferences changed.");
      if (device.recorded || replay) {
        const at = new Date(data.startedAt);
        if (
          !device.recorded ||
          !homeAssistantSighting ||
          !replay ||
          !device.after ||
          +at <= +device.after ||
          +at > Date.now() ||
          +at < Date.now() - 600000
        )
          throw new HttpError(409, "Camera event already saved or expired.");
        // Consent and the event cursor move atomically with the insert.
        await tx
          .update(devices)
          .set({ replayAfter: at })
          .where(eq(devices.id, data.deviceId));
      }
      if (!file?.isFile() || file.size === 0)
        throw new HttpError(
          400,
          "Upload the MP4 into the private recordings directory before registering it.",
        );
      await tx.insert(recordings).values({
        ...data,
        startedAt: new Date(data.startedAt),
        id,
        householdId: device.householdId,
        reviewed: false,
        routineRule:
          homeAssistantSighting &&
          !data.cameraEvents?.some((k) => k === "person" || k === "vehicle")
            ? device.routineRule
            : null,
      });
    });
    return Response.json({ id }, { status: 201 });
  } catch (e) {
    return apiError(e);
  }
}
