import {
  apiError,
  household,
  householdName,
  identity,
  sameOrigin,
} from "@/lib/access";
import { auth } from "@/lib/auth";
import { z } from "zod";
export async function GET(request: Request) {
  try {
    const ctx = await household(request.headers);
    return Response.json({
      id: ctx.householdId,
      name: await householdName(ctx.householdId),
      role: ctx.role,
    });
  } catch (e) {
    return apiError(e);
  }
}
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    await identity(request.headers);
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
