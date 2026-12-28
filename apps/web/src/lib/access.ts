import { requiresTwoFactor } from "./two-factor-policy";
import { eq } from "drizzle-orm";
import { auth } from "./auth";
import { trustedWebOrigins } from "./app-url";
import { db, sqliteCode } from "./db";
import { member, organization } from "./schema";

import { HttpError } from "./http-error";
export { HttpError } from "./http-error";
export async function identity(headers: Headers) {
  const session = await auth.api.getSession({ headers });
  if (!session) throw new HttpError(401, "Sign in to continue.");
  if (requiresTwoFactor() && !session.user.twoFactorEnabled)
    throw new HttpError(403, "Set up two-factor authentication first.");
  return session;
}
export async function household(headers: Headers) {
  const current = await identity(headers);
  const memberships = await db
    .select()
    .from(member)
    .where(eq(member.userId, current.user.id));
  const selected = current.session.activeOrganizationId;
  const membership = selected
    ? memberships.find((m) => m.organizationId === selected)
    : memberships[0];
  if (!membership)
    throw new HttpError(
      409,
      "Open the invitation from your family to join their household.",
    );
  return {
    ...current,
    householdId: membership.organizationId,
    memberId: membership.id,
    role: membership.role,
  };
}
export function requireEditor(role: string) {
  if (
    !role
      .split(",")
      .some((r) => r === "owner" || r === "admin" || r === "editor")
  )
    throw new HttpError(
      403,
      "A household owner, admin or editor must make this change.",
    );
}
export function requireAdmin(role: string) {
  if (!role.split(",").some((r) => r === "owner" || r === "admin"))
    throw new HttpError(
      403,
      "A household owner or admin must make this change.",
    );
}
export async function householdName(id: string) {
  return (
    (await db.select().from(organization).where(eq(organization.id, id)))[0]
      ?.name ?? "Your household"
  );
}
export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && !trustedWebOrigins.includes(origin))
    throw new HttpError(403, "Untrusted request origin.");
}
export function apiError(error: unknown) {
  if (error instanceof HttpError)
    return Response.json({ error: error.message }, { status: error.status });
  if (
    error instanceof Error &&
    "statusCode" in error &&
    typeof error.statusCode === "number" &&
    error.statusCode >= 400 &&
    error.statusCode < 500
  )
    return Response.json(
      {
        error:
          "The request was rejected. Check your account access or invitation.",
      },
      { status: error.statusCode },
    );
  if (error instanceof Error && error.name === "ZodError")
    return Response.json(
      { error: "Check the submitted fields." },
      { status: 400 },
    );
  console.error(
    "API request failed",
    sqliteCode(error) ??
      (error instanceof Error ? error.name : "Unknown error"),
  );
  return Response.json(
    { error: "The request could not be completed." },
    { status: 500 },
  );
}
