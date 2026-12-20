import {
  androidRelease,
  testFlightJoin,
  type PhoneLinks,
} from "./install-links";

// Resolve the operator's public links on the server. Never pass a personal
// invitation or an unvalidated destination through to a client component.
export function phoneLinks(): PhoneLinks {
  return {
    server: publicAppURL()?.origin,
    android: androidRelease(process.env.NIBLIE_ANDROID_RELEASE),
    join: testFlightJoin(process.env.TESTFLIGHT_JOIN_URL),
  };
}

/** Both the app server and the address used in links are operator-configured.
 * Never derive a trusted origin from an incoming Host or Origin header. */
export const authBaseURL =
  process.env.BETTER_AUTH_URL || "http://localhost:3000";

export function publicAppURL() {
  const value = process.env.APP_PUBLIC_URL || authBaseURL;
  if (!URL.canParse(value)) return null;
  const url = new URL(value);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.hostname.includes("*")
  )
    return null;
  return url;
}

export const trustedWebOrigins = [
  new URL(authBaseURL).origin,
  publicAppURL()?.origin,
  ...(process.env.TRUSTED_ORIGINS ?? "")
    .split(",")
    .map((value) => value.trim()),
].filter((origin): origin is string => Boolean(origin));
