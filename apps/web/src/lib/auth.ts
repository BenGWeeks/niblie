import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { bearer, organization, twoFactor } from "better-auth/plugins";
import { expo } from "@better-auth/expo";
import { db } from "./db";
import { sendInvitationEmail } from "./invitation-email";
import {
  defaultAc,
  ownerAc,
  adminAc,
  memberAc,
} from "better-auth/plugins/organization/access";

export const auth = betterAuth({
  appName: "Niblie",
  baseURL: process.env.BETTER_AUTH_URL ?? "http://localhost:3000",
  secret: process.env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, { provider: "sqlite" }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 12,
    disableSignUp: process.env.ALLOW_SIGNUP === "false",
  },
  trustedOrigins: [
    "niblie://",
    ...(process.env.TRUSTED_ORIGINS?.split(",").filter(Boolean) ?? []),
  ],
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
