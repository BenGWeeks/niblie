import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { apiError, HttpError, identity, sameOrigin } from "@/lib/access";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { member, organization } from "@/lib/schema";

export async function GET(request: Request) {
  try {
    const current = await identity(request.headers);
    const households = await db
      .select({
        id: organization.id,
        name: organization.name,
        role: member.role,
      })
      .from(member)
      .innerJoin(organization, eq(member.organizationId, organization.id))
      .where(eq(member.userId, current.user.id));
    return Response.json(
      { households },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return apiError(error);
  }
}
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const current = await identity(request.headers);
    const { id } = z
      .object({ id: z.string().min(1).max(100) })
      .strict()
      .parse(await request.json());
    const [membership] = await db
      .select({ id: member.id })
      .from(member)
      .where(
        and(eq(member.userId, current.user.id), eq(member.organizationId, id)),
      );
    if (!membership) throw new HttpError(404, "Household not found.");
    return await auth.api.setActiveOrganization({
      headers: request.headers,
      body: { organizationId: id },
      asResponse: true,
    });
  } catch (error) {
    return apiError(error);
  }
}
