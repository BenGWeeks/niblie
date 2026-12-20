import { and, eq, exists, isNotNull } from "drizzle-orm";
import { z } from "zod";
import sharp from "sharp";
import { requireBridge } from "@/lib/bridge-access";
import { db } from "@/lib/db";
import {
  cameraMotion,
  cameraSource,
  currentReplay,
} from "@/lib/camera-signals";
import { cameraVideo, videoAfter } from "@/lib/camera-stream";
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
    const params = new URL(request.url).searchParams;
    const deviceId = params.get("deviceId");
    if (deviceId === null) {
      const rows = await db
        .select({
          deviceId: devices.id,
          household: devices.householdId,
          entity: devices.homeAssistantEntityId,
          recorded: devices.recordedPreview,
          after: devices.replayAfter,
          motion: devices.recordMotion,
        })
        .from(devices)
        .innerJoin(
          homeAssistantConnections,
          eq(devices.householdId, homeAssistantConnections.householdId),
        )
        .where(enabled);
      const cameras = await Promise.all(
        rows.map(
          async ({ deviceId, household, entity, recorded, after, motion }) => {
            if (!entity) return;
            const limited = AbortSignal.any([
              request.signal,
              AbortSignal.timeout(4500),
            ]);
            const source = await homeAssistantConnection(household)
              .then((connection) => cameraSource(connection, entity, limited))
              .catch(() => undefined);
            // Live image sources still work when HA template access is restricted.
            // An event-only camera cannot silently become a live image sampler.
            if (!source)
              return recorded || /_live_view$/.test(entity)
                ? undefined
                : { deviceId };
            if (!source.recorded) {
              if (recorded || /_live_view$/.test(entity)) return;
              return source.streaming && Date.now() >= videoAfter(after)
                ? { deviceId, video: true }
                : { deviceId };
            }
            const now = new Date();
            const [checked] = await db
              .update(devices)
              .set({
                lastDetectionCheck: now,
                recordedPreview: true,
                ...(!after ? { replayAfter: now } : {}),
              })
              .where(
                and(
                  enabled,
                  eq(devices.id, deviceId),
                  eq(devices.homeAssistantEntityId, entity),
                ),
              )
              .returning({ since: devices.replayAfter });
            if (!checked) return;
            return {
              deviceId,
              recorded: true,
              motion,
              event: currentReplay(source, checked.since),
            };
          },
        ),
      );
      return Response.json({ cameras: cameras.filter(Boolean) }, { headers });
    }
    const [d] = await db
      .select()
      .from(devices)
      .where(and(enabled, eq(devices.id, z.uuid().parse(deviceId))));
    if (!d?.homeAssistantEntityId)
      throw new HttpError(404, "Camera not monitored.");
    const connection = await homeAssistantConnection(d.householdId);
    const replay = params.get("replay");
    if (replay !== null) {
      const source = await cameraSource(
        connection,
        d.homeAssistantEntityId,
        request.signal,
      );
      const event = currentReplay(source, d.replayAfter);
      if (
        !d.recordedPreview ||
        !event ||
        replay !== event.key ||
        String(event.at) !== params.get("at")
      )
        throw new HttpError(409, "Recorded event is no longer current.");
      const stream = await homeAssistantRequest(
        connection,
        "/api/camera_proxy_stream/" +
          encodeURIComponent(d.homeAssistantEntityId),
        request.signal,
      );
      const type = stream.headers.get("content-type") ?? "";
      if (!stream.body || !/^multipart\/x-mixed-replace\b/i.test(type)) {
        await stream.body?.cancel();
        throw new HttpError(502, "Camera event is unavailable.");
      }
      return new Response(stream.body, {
        headers: {
          ...headers,
          "Content-Type": type,
          ...(d.recordMotion ? { "X-Niblie-Motion": "1" } : {}),
        },
      });
    }
    if (d.recordedPreview)
      throw new HttpError(409, "Recorded camera requires a new event.");
    if (params.has("video")) {
      const after = z.coerce
        .number()
        .int()
        .safe()
        .positive()
        .parse(params.get("after"));
      const entity = d.homeAssistantEntityId;
      if (/_live_view$/.test(entity))
        throw new HttpError(409, "Live video unavailable.");
      const signal = AbortSignal.any([
        request.signal,
        AbortSignal.timeout(36000),
      ]);
      const source = await cameraSource(connection, entity, signal);
      if (!source.streaming || source.recorded)
        throw new HttpError(409, "Live video unavailable.");
      const segment = await cameraVideo(
        connection,
        entity,
        Math.max(after, videoAfter(d.replayAfter)),
        signal,
        true,
      ).catch(() => {
        throw new HttpError(502, "Camera video unavailable.");
      });
      if (!segment) return new Response(null, { status: 204, headers });
      // Stream start-up can take several seconds. Recheck both the device
      // and its capture window before passing any frames to the worker.
      const [current] = await db
        .select({ motion: devices.recordMotion, after: devices.replayAfter })
        .from(devices)
        .innerJoin(
          homeAssistantConnections,
          eq(devices.householdId, homeAssistantConnections.householdId),
        )
        .where(
          and(
            enabled,
            eq(devices.id, d.id),
            eq(devices.householdId, d.householdId),
            eq(devices.homeAssistantEntityId, entity),
            eq(devices.recordedPreview, false),
          ),
        );
      if (!current || segment.start < videoAfter(current.after))
        throw new HttpError(409, "Recording source changed.");
      return new Response(new Uint8Array(segment.video), {
        headers: {
          ...headers,
          "Content-Type": "video/mp4",
          "X-Niblie-Start": String(segment.start),
          "X-Niblie-Duration": String(segment.duration),
          ...(d.recordMotion && current.motion
            ? { "X-Niblie-Motion": "1" }
            : {}),
        },
      });
    }
    const response = await homeAssistantRequest(
      connection,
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
    const { deviceId, startedAt, endedAt, replay } = z
      .object({
        deviceId: z.uuid(),
        startedAt: z.iso.datetime().optional(),
        replay: z
          .string()
          .regex(/^[0-9a-f]{32}$/)
          .optional(),
        endedAt: z.iso.datetime().optional(),
      })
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
        entity: devices.homeAssistantEntityId,
        motion: devices.recordMotion,
        recorded: devices.recordedPreview,
        after: devices.replayAfter,
      });
    if (!updated) throw new HttpError(404, "Camera not monitored.");
    if (
      !updated.recorded &&
      updated.after &&
      startedAt &&
      Date.parse(startedAt) < +updated.after
    )
      throw new HttpError(409, "Camera recording preferences changed.");
    let recordedSignal;
    if (updated.recorded || replay) {
      if (!updated.recorded || !updated.entity || !replay || !startedAt)
        throw new HttpError(409, "Recording source changed.");
      const source = await cameraSource(
        await homeAssistantConnection(updated.householdId),
        updated.entity,
        request.signal,
      );
      const event = currentReplay(source, updated.after);
      if (!event || event.key !== replay || event.at !== Date.parse(startedAt))
        throw new HttpError(409, "Camera event changed during capture.");
      recordedSignal = { at: event.at, kinds: [event.kind] };
    }
    if (!updated.motion) return Response.json({ saved: true }, { headers });
    const [settings] = await db
      .select({ sensitivity: recordingSettings.motionSensitivity })
      .from(recordingSettings)
      .where(eq(recordingSettings.householdId, updated.householdId));
    const motion = motionPresets[settings?.sensitivity ?? "medium"];
    const entity = updated.entity;
    const signal =
      recordedSignal ??
      (entity && startedAt && endedAt
        ? await homeAssistantConnection(updated.householdId)
            .then((connection) =>
              cameraMotion(
                connection,
                entity,
                Date.parse(startedAt),
                Date.parse(endedAt),
                request.signal,
              ),
            )
            .catch(() => undefined)
        : undefined);
    return Response.json({ saved: true, motion, signal }, { headers });
  } catch (e) {
    return apiError(e);
  }
}
