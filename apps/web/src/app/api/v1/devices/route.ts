import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { apiError, household, requireAdmin, sameOrigin } from "@/lib/access";
import { db } from "@/lib/db";
import { devices } from "@/lib/schema";
import { requireCameraBinding } from "@/lib/camera-binding";
export async function GET(request: Request) {
  try {
    const { householdId } = await household(request.headers);
    return Response.json({
      devices: await db
        .select()
        .from(devices)
        .where(eq(devices.householdId, householdId)),
    });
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
    const device = {
      ...data,
      id: randomUUID(),
      householdId,
      enabled: true,
      createdAt: new Date(),
    };
    await db.insert(devices).values(device);
    return Response.json({ device }, { status: 201 });
  } catch (e) {
    return apiError(e);
  }
}
