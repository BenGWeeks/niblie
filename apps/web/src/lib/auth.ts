import { rejectedSignIn } from "./sign-in-diagnostics";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import {
  findPendingInvitation,
  invitedRegistrationEnabled,
} from "./pending-invitation";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { bearer, organization, twoFactor } from "better-auth/plugins";
import { expo } from "@better-auth/expo";
import { db } from "./db";
import { sendInvitationEmail } from "./invitation-email";
import { authBaseURL, trustedWebOrigins } from "./app-url";
import {
  defaultAc,
  ownerAc,
  adminAc,
  memberAc,
} from "better-auth/plugins/organization/access";

async function requireInvitation(headers: Headers | undefined, email: unknown) {
  const id = headers?.get("x-niblie-invitation");
  const pending =
    id && invitedRegistrationEnabled() ? await findPendingInvitation(id) : null;
  if (
    !pending ||
    typeof email !== "string" ||
    pending.email.toLowerCase() !== email.trim().toLowerCase()
  ) {
    throw new APIError("FORBIDDEN", {
      message:
        "Open your current family invitation and use the email address it was sent to.",
    });
  }
}

export const auth = betterAuth({
  appName: "Niblie",
  baseURL: authBaseURL,
  secret: process.env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, { provider: "sqlite" }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 12,
    disableSignUp: !invitedRegistrationEnabled(),
  },
  hooks: {
    after: createAuthMiddleware(async (ctx) => {
      const outcome = ctx.context.returned;
      if (!(outcome instanceof APIError)) return;
      const line = rejectedSignIn(
        process.env.NIBLIE_LOG_FAILED_SIGNINS === "true",
        ctx.path,
        outcome.body?.code,
        ctx.body?.email,
        ctx.body?.password,
      );
      if (line) console.warn(line);
    }),
    before: createAuthMiddleware(async (ctx) => {
      // Only Niblie's household routes apply membership, role and 2FA checks.
      if (ctx.request && ctx.path.startsWith("/organization/"))
        throw new APIError("FORBIDDEN", {
          message: "Use the household settings in Niblie.",
        });
      // Reject unsolicited signup before checking whether the email exists.
      if (ctx.path === "/sign-up/email")
        await requireInvitation(ctx.headers, ctx.body?.email);
    }),
  },
  databaseHooks: {
    user: {
      create: {
        async before(user, ctx) {
          // Recheck the actual account email after password hashing. An invite
          // can be cancelled or expire while someone fills in the form.
          await requireInvitation(ctx?.headers, user.email);
        },
      },
    },
  },
  trustedOrigins: ["niblie://", ...trustedWebOrigins],
  plugins: [
    organization({
      sendInvitationEmail,
      roles: {
        owner: ownerAc,
        admin: adminAc,
        member: memberAc,
        editor: defaultAc.newRole({}),
        viewer: defaultAc.newRole({}),
      },
    }),
    twoFactor({ issuer: "Niblie" }),
    bearer(),
    expo(),
  ],
  rateLimit: { enabled: true, window: 60, max: 60 },
  session: { expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 24 },
});
