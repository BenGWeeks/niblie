import { eq } from "drizzle-orm";
import { auth } from "./auth";
import { db } from "./db";
import { member, organization } from "./schema";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export async function identity(headers: Headers, requireTwoFactor = true) {
  const session = await auth.api.getSession({ headers });
  if (!session) throw new HttpError(401, "Sign in to continue.");
  if (requireTwoFactor && !session.user.twoFactorEnabled)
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
    throw new HttpError(409, "Create or join a household in Settings first.");
  return {
    ...current,
    householdId: membership.organizationId,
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
  const expected = new URL(
    process.env.BETTER_AUTH_URL ?? "http://localhost:3000",
  ).origin;
  if (
    origin &&
    origin !== expected &&
    !(process.env.TRUSTED_ORIGINS ?? "").split(",").includes(origin)
  )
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
    error instanceof Error ? error.message : "Unknown error",
  );
  return Response.json(
    { error: "The request could not be completed." },
    { status: 500 },
  );
}
