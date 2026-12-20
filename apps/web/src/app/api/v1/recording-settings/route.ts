import { eq } from "drizzle-orm";
import {
  defaultRetentionDays,
  maxRetentionDays,
} from "@/lib/recording-settings";
import { z } from "zod";
import { apiError, household, requireAdmin, sameOrigin } from "@/lib/access";
import { db } from "@/lib/db";
import { recordingSettings } from "@/lib/schema";
export async function GET(request: Request) {
  try {
    const ctx = await household(request.headers);
    const [settings] = await db
      .select()
      .from(recordingSettings)
      .where(eq(recordingSettings.householdId, ctx.householdId));
    return Response.json(
      {
        motionSensitivity: settings?.motionSensitivity ?? "medium",
        ...(settings?.protectedBefore
          ? { protectedBefore: settings.protectedBefore.toISOString() }
          : {}),
        retentionDays: settings?.retentionDays ?? defaultRetentionDays,
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    return apiError(e);
  }
}
export async function PUT(request: Request) {
  try {
    sameOrigin(request);
    const ctx = await household(request.headers);
    requireAdmin(ctx.role);
    const { includeOlder, ...data } = z
      .object({
        motionSensitivity: z.enum(["low", "medium", "high"]),
        retentionDays: z.number().int().min(1).max(maxRetentionDays).optional(),
        includeOlder: z.literal(true).optional(),
      })
      .strict()
      .refine(
        (value) => !value.includeOlder || value.retentionDays !== undefined,
      )
      .parse(await request.json());
    await db
      .insert(recordingSettings)
      .values({ householdId: ctx.householdId, ...data })
      .onConflictDoUpdate({
        target: recordingSettings.householdId,
        set: { ...data, ...(includeOlder ? { protectedBefore: null } : {}) },
      });
    return Response.json({ saved: true });
  } catch (e) {
    return apiError(e);
  }
}
