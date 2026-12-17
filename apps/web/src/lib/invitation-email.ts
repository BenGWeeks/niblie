import nodemailer from "nodemailer";
export function invitationUrl(id: string) {
  return new URL(
    `/invite/${encodeURIComponent(id)}`,
    process.env.APP_PUBLIC_URL ??
      process.env.BETTER_AUTH_URL ??
      "http://localhost:3000",
  ).href;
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
  await nodemailer
    .createTransport(process.env.SMTP_URL)
    .sendMail({
      from: process.env.SMTP_FROM,
      to: email,
      subject: `Join ${organization.name} on Niblie`,
      text: `You’ve been invited to ${organization.name} on Niblie.\n\nSign in with this email address, set up two-factor authentication, and accept your invitation:\n${invitationUrl(id)}\n\nIf you weren’t expecting this invitation, you can ignore it.\n\nNiblie`,
    });
}
