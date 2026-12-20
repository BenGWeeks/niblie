import { timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { devices, recordingSettings } from "@/lib/schema";
import { motionPresets } from "@/lib/recording-settings";
import { apiError, HttpError } from "@/lib/access";
export async function GET(request: Request) {
  try {
    const expected = process.env.BRIDGE_INGEST_TOKEN,
      actual = request.headers.get("authorization")?.replace(/^Bearer /, "");
    if (
      !expected ||
      expected.length < 32 ||
      !actual ||
      Buffer.byteLength(actual) !== Buffer.byteLength(expected) ||
      !timingSafeEqual(Buffer.from(actual), Buffer.from(expected))
    )
      throw new HttpError(401, "Invalid bridge credentials.");
    const id = z
      .uuid()
      .parse(new URL(request.url).searchParams.get("deviceId"));
    const [device] = await db.select().from(devices).where(eq(devices.id, id));
    if (!device?.enabled) throw new HttpError(404, "Device not found.");
    const [settings] = await db
      .select()
      .from(recordingSettings)
      .where(eq(recordingSettings.householdId, device.householdId));
    const sensitivity = settings?.motionSensitivity ?? "medium";
    return Response.json(
      { sensitivity, ...motionPresets[sensitivity] },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return apiError(e);
  }
}
