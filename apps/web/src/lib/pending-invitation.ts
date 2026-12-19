import { and, eq, gt } from "drizzle-orm";
import { db } from "./db";
import { invitation } from "./schema";

/** Listing, signup, the join page and cancellation share the same expiry rule. */
export function pendingInvitation() {
  return and(
    eq(invitation.status, "pending"),
    gt(invitation.expiresAt, new Date()),
  );
}

export function invitedRegistrationEnabled() {
  // The old flag can close enrollment entirely. It never opens public signup.
  return process.env.ALLOW_SIGNUP !== "false";
}

export async function findPendingInvitation(id: string) {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return null;
  const [pending] = await db
    .select({ id: invitation.id, email: invitation.email })
    .from(invitation)
    .where(and(eq(invitation.id, id), pendingInvitation()));
  return pending ?? null;
}

export async function registrationInvitation(next: string) {
  if (!invitedRegistrationEnabled() || !next.startsWith("/invite/")) return;
  const pending = await findPendingInvitation(next.slice("/invite/".length));
  return pending?.id;
}
