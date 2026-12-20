import { eq } from "drizzle-orm";
import { z } from "zod";
import { apiError, household, requireAdmin, sameOrigin } from "@/lib/access";
import { db } from "@/lib/db";
import { devices, homeAssistantConnections } from "@/lib/schema";
import {
  encryptHomeAssistantToken,
  homeAssistantCameras,
  homeAssistantUrl,
} from "@/lib/home-assistant";
export async function GET(request: Request) {
  try {
    const ctx = await household(request.headers);
    const canManage = ctx.role
      .split(",")
      .some((r) => ["owner", "admin"].includes(r));
    const [saved] = await db
      .select({
        url: homeAssistantConnections.url,
        updatedAt: homeAssistantConnections.updatedAt,
      })
      .from(homeAssistantConnections)
      .where(eq(homeAssistantConnections.householdId, ctx.householdId));
    return Response.json(
      {
        connected: !!saved,
        canManage,
        ...(canManage && saved
          ? { url: saved.url, updatedAt: saved.updatedAt }
          : {}),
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
    const input = z
      .object({
        url: z.string().max(2048),
        token: z.string().trim().min(20).max(8192),
      })
      .strict()
      .parse(await request.json());
    const url = homeAssistantUrl(input.url),
      encryptedToken = encryptHomeAssistantToken(input.token, ctx.householdId);
    const cameras = await homeAssistantCameras({ url, token: input.token });
    const values = {
      householdId: ctx.householdId,
      url,
      encryptedToken,
      updatedAt: new Date(),
    };
    const [old] = await db
      .select({ url: homeAssistantConnections.url })
      .from(homeAssistantConnections)
      .where(eq(homeAssistantConnections.householdId, ctx.householdId));
    if (old?.url !== url)
      await db
        .update(devices)
        .set({
          recordSightings: false,
          recordMotion: false,
          lastDetectionCheck: null,
          replayAfter: null,
        })
        .where(eq(devices.householdId, ctx.householdId));
    await db
      .insert(homeAssistantConnections)
      .values(values)
      .onConflictDoUpdate({
        target: homeAssistantConnections.householdId,
        set: { url, encryptedToken, updatedAt: values.updatedAt },
      });
    return Response.json({ saved: true, cameraCount: cameras.length });
  } catch (e) {
    return apiError(e);
  }
}
export async function DELETE(request: Request) {
  try {
    sameOrigin(request);
    const ctx = await household(request.headers);
    requireAdmin(ctx.role);
    await db
      .update(devices)
      .set({
        recordSightings: false,
        recordMotion: false,
        lastDetectionCheck: null,
        replayAfter: null,
      })
      .where(eq(devices.householdId, ctx.householdId));
    await db
      .delete(homeAssistantConnections)
      .where(eq(homeAssistantConnections.householdId, ctx.householdId));
    return Response.json({ deleted: true });
  } catch (e) {
    return apiError(e);
  }
}
