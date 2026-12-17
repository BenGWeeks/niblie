import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { apiError, household, requireAdmin, sameOrigin } from "@/lib/access";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { invitation, member, user } from "@/lib/schema";
import { invitationUrl } from "@/lib/invitation-email";
export async function GET(request: Request) {
  try {
    const ctx = await household(request.headers);
    const canInvite = ctx.role
      .split(",")
      .some((r) => r === "owner" || r === "admin");
    const members = await db
      .select({
        id: member.id,
        name: user.name,
        email: user.email,
        role: member.role,
      })
      .from(member)
      .innerJoin(user, eq(member.userId, user.id))
      .where(eq(member.organizationId, ctx.householdId));
    const invites = canInvite
      ? await db
          .select({
            id: invitation.id,
            email: invitation.email,
            role: invitation.role,
            expiresAt: invitation.expiresAt,
          })
          .from(invitation)
          .where(
            and(
              eq(invitation.organizationId, ctx.householdId),
              eq(invitation.status, "pending"),
            ),
          )
      : [];
    return Response.json(
      {
        members,
        canInvite,
        invitations: invites
          .filter((i) => i.expiresAt.getTime() > Date.now())
          .map((i) => ({ ...i, url: invitationUrl(i.id) })),
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return apiError(error);
  }
}
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const ctx = await household(request.headers);
    requireAdmin(ctx.role);
    const data = z
      .object({
        email: z.email().transform((s) => s.toLowerCase()),
        role: z.enum(["member", "admin", "editor", "viewer"]).default("viewer"),
      })
      .parse(await request.json());
    const invite = await auth.api.createInvitation({
      headers: request.headers,
      body: { ...data, organizationId: ctx.householdId },
    });
    return Response.json(
      {
        id: invite.id,
        email: invite.email,
        url: invitationUrl(invite.id),
        emailSent: !!(process.env.SMTP_URL && process.env.SMTP_FROM),
      },
      { status: 201 },
    );
  } catch (error) {
    return apiError(error);
  }
}
