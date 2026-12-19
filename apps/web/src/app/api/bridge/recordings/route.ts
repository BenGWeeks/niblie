import { randomUUID, timingSafeEqual } from "node:crypto";
import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { devices, recordings } from "@/lib/schema";
import { apiError, HttpError } from "@/lib/access";
export async function POST(request: Request) {
  try {
    const expected = process.env.BRIDGE_INGEST_TOKEN;
    const actual = request.headers
      .get("authorization")
      ?.replace(/^Bearer /, "");
    if (
      !expected ||
      expected.length < 32 ||
      !actual ||
      Buffer.byteLength(actual) !== Buffer.byteLength(expected) ||
      !timingSafeEqual(Buffer.from(actual), Buffer.from(expected))
    )
      throw new HttpError(401, "Invalid bridge credentials.");
    const data = z
      .object({
        deviceId: z.string().uuid(),
        filename: z.string().regex(/^[a-zA-Z0-9_-]+\.mp4$/),
        startedAt: z.iso.datetime(),
        durationSeconds: z.number().int().min(1).max(86400),
        source: z.enum(["local-camera", "motion-camera", "animal-camera", "sd-import"]),
      })
      .parse(await request.json());
    const [device] = await db
      .select()
      .from(devices)
      .where(eq(devices.id, data.deviceId));
    if (!device || !device.enabled)
      throw new HttpError(404, "Device not found.");
    if (!device.kind.includes("camera"))
      throw new HttpError(400, "Recordings require a camera device.");
    if(device.homeAssistantEntityId && (!device.recordSightings||data.source!=="animal-camera"))
      throw new HttpError(409,"Sighting capture is disabled or the clip has no animal.");
    const file = await stat(
      /* turbopackIgnore: true */ resolve(
        process.env.RECORDINGS_DIR ?? "./data/recordings",
        data.filename,
      ),
    ).catch(() => null);
    if (!file?.isFile() || file.size === 0)
      throw new HttpError(
        400,
        "Upload the MP4 into the private recordings directory before registering it.",
      );
    const recording = {
      ...data,
      startedAt: new Date(data.startedAt),
      id: randomUUID(),
      householdId: device.householdId,
      reviewed: false,
    };
    await db.insert(recordings).values(recording);
    return Response.json({ id: recording.id }, { status: 201 });
  } catch (e) {
    return apiError(e);
  }
}
