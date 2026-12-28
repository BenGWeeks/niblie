import { requiresTwoFactor } from "./two-factor-policy";
import nodemailer from "nodemailer";
import { publicAppURL } from "./app-url";
import { HttpError } from "./http-error";
export function invitationUrl(id: string) {
  const base = publicAppURL();
  if (!base)
    throw new HttpError(503, "The invitation address needs configuration.");
  return new URL(`/invite/${encodeURIComponent(id)}`, base).href;
}
export async function sendInvitationEmail({
  id,
  email,
  organization,
}: {
  id: string;
  email: string;
  organization: { name: string };
}) {
  if (!process.env.SMTP_URL || !process.env.SMTP_FROM) return;
  await nodemailer.createTransport(process.env.SMTP_URL).sendMail({
    from: process.env.SMTP_FROM,
    to: email,
    subject: `Join ${organization.name} on Niblie`,
    text: `You’ve been invited to ${organization.name} on Niblie.\n\nOpen this link and use the email address that received this invitation. Choose Set up family access if you’re new, or Sign in if you already have an account.${requiresTwoFactor() ? " You’ll need an authenticator app to join." : ""}\n${invitationUrl(id)}\n\nIf you weren’t expecting this invitation, you can ignore it.\n\nNiblie`,
  });
}
