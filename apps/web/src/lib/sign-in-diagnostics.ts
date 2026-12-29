import { z } from "zod";

const address = z.email().max(254);

// Never serialise the request, credentials, session or provider error.
// A bare password pasted in the username field must not become a log line.
export function rejectedSignIn(
  enabled: boolean,
  path: string,
  code: unknown,
  email: unknown,
  password: unknown,
) {
  if (
    !enabled ||
    path !== "/sign-in/email" ||
    code !== "INVALID_EMAIL_OR_PASSWORD"
  )
    return;
  if (
    typeof email !== "string" ||
    typeof password !== "string" ||
    email.length > 254 ||
    /[\r\n]/.test(email)
  )
    return;
  const parsed = address.safeParse(email.trim());
  if (
    !parsed.success ||
    parsed.data.toLowerCase() === password.trim().toLowerCase()
  )
    return;
  return JSON.stringify({ event: "sign_in_rejected", email: parsed.data });
}
