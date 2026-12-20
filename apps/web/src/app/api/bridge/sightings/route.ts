import { and, eq, exists, isNotNull } from "drizzle-orm";
import { z } from "zod";
import sharp from "sharp";
import { requireBridge } from "@/lib/bridge-access";
import { db } from "@/lib/db";
import { motionPresets } from "@/lib/recording-settings";
import {
  devices,
  homeAssistantConnections,
  recordingSettings,
} from "@/lib/schema";
import { apiError, HttpError } from "@/lib/access";
import {
  homeAssistantConnection,
  homeAssistantRequest,
} from "@/lib/home-assistant";

const headers = { "Cache-Control": "private, no-store" };
const enabled = and(
  eq(devices.enabled, true),
  eq(devices.kind, "camera"),
  eq(devices.recordSightings, true),
  isNotNull(devices.homeAssistantEntityId),
);
export async function GET(request: Request) {
  try {
    requireBridge(request);
    const deviceId = new URL(request.url).searchParams.get("deviceId");
    if (deviceId === null) {
      const cameras = await db
        .select({ deviceId: devices.id })
        .from(devices)
        .innerJoin(
          homeAssistantConnections,
          eq(devices.householdId, homeAssistantConnections.householdId),
        )
        .where(enabled);
      return Response.json({ cameras }, { headers });
    }
    const [d] = await db
      .select()
      .from(devices)
      .where(and(enabled, eq(devices.id, z.uuid().parse(deviceId))));
    if (!d?.homeAssistantEntityId)
      throw new HttpError(404, "Camera not monitored.");
    const response = await homeAssistantRequest(
      await homeAssistantConnection(d.householdId),
      "/api/camera_proxy/" + encodeURIComponent(d.homeAssistantEntityId),
      request.signal,
    );
    if (
      !response.body ||
      !/^image\/(jpeg|png|webp)\b/.test(
        response.headers.get("content-type") ?? "",
      )
    )
      throw new HttpError(502, "Camera image unavailable.");
    const reader = response.body.getReader(),
      chunks: Uint8Array[] = [];
    let bytes = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 10 * 1024 * 1024) {
        await reader.cancel();
        throw new HttpError(413, "Camera image too large.");
      }
      chunks.push(value);
    }
    const jpeg = await sharp(Buffer.concat(chunks), {
      limitInputPixels: 20000000,
    })
      .rotate()
      .resize(960, 540, { fit: "contain" })
      .jpeg()
      .toBuffer();
    return new Response(new Uint8Array(jpeg), {
      headers: {
        ...headers,
        "Content-Type": "image/jpeg",
        ...(d.recordMotion ? { "X-Niblie-Motion": "1" } : {}),
      },
    });
  } catch (e) {
    return apiError(e);
  }
}
export async function POST(request: Request) {
  try {
    requireBridge(request);
    const { deviceId } = z
      .object({ deviceId: z.uuid() })
      .strict()
      .parse(await request.json());
    const [updated] = await db
      .update(devices)
      .set({ lastDetectionCheck: new Date() })
      .where(
        and(
          enabled,
          eq(devices.id, deviceId),
          exists(
            db
              .select({ id: homeAssistantConnections.householdId })
              .from(homeAssistantConnections)
              .where(
                eq(homeAssistantConnections.householdId, devices.householdId),
              ),
          ),
        ),
      )
      .returning({
        householdId: devices.householdId,
        motion: devices.recordMotion,
      });
    if (!updated) throw new HttpError(404, "Camera not monitored.");
    if (!updated.motion) return Response.json({ saved: true }, { headers });
    const [settings] = await db
      .select({ sensitivity: recordingSettings.motionSensitivity })
      .from(recordingSettings)
      .where(eq(recordingSettings.householdId, updated.householdId));
    const motion = motionPresets[settings?.sensitivity ?? "medium"];
    return Response.json({ saved: true, motion }, { headers });
  } catch (e) {
    return apiError(e);
  }
}
