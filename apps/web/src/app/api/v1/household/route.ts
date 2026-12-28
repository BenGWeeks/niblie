import { requiresTwoFactor } from "@/lib/two-factor-policy";
import {
  apiError,
  household,
  householdName,
  HttpError,
  requireAdmin,
  sameOrigin,
} from "@/lib/access";
import { auth } from "@/lib/auth";
import { serverVersion } from "@/lib/server-version";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { organization } from "@/lib/schema";
export async function PATCH(request: Request) {
  try {
    sameOrigin(request);
    const ctx = await household(request.headers);
    requireAdmin(ctx.role);
    const { name } = z
      .object({ name: z.string().trim().min(1).max(100) })
      .strict()
      .parse(await request.json());
    await db
      .update(organization)
      .set({ name })
      .where(eq(organization.id, ctx.householdId));
    return Response.json({ saved: true });
  } catch (error) {
    return apiError(error);
  }
}
export async function GET(request: Request) {
  try {
    const ctx = await household(request.headers);
    return Response.json({
      id: ctx.householdId,
      name: await householdName(ctx.householdId),
      role: ctx.role,
      serverVersion: serverVersion(),
      requireTwoFactor: requiresTwoFactor(),
    });
  } catch (e) {
    return apiError(e);
  }
}
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const ctx = await household(request.headers);
    if (!ctx.role.split(",").includes("owner"))
      throw new HttpError(403, "Only an owner can create another household.");
    const { name } = z
      .object({ name: z.string().trim().min(1).max(100) })
      .parse(await request.json());
    const result = await auth.api.createOrganization({
      headers: request.headers,
      body: { name, slug: `home-${crypto.randomUUID()}` },
    });
    if (!result)
      return Response.json(
        { error: "Household could not be created." },
        { status: 400 },
      );
    return Response.json({ id: result.id, name: result.name }, { status: 201 });
  } catch (e) {
    return apiError(e);
  }
}
