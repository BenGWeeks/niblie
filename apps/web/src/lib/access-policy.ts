import { requiresTwoFactor } from "./two-factor-policy";
import { HttpError } from "./http-error";

export function checkAccess(
  session: { user: { twoFactorEnabled?: boolean | null } } | null,
): asserts session {
  if (!session) throw new HttpError(401, "Sign in to continue.");
  if (requiresTwoFactor() && !session.user.twoFactorEnabled)
    throw new HttpError(403, "Set up two-factor authentication first.");
}

export function selectMembership<T extends { organizationId: string }>(
  memberships: T[],
  selected?: string | null,
) {
  const membership = selected
    ? memberships.find((m) => m.organizationId === selected)
    : memberships[0];
  if (!membership)
    throw new HttpError(
      409,
      "Open the invitation from your family to join their household.",
    );
  return membership;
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
