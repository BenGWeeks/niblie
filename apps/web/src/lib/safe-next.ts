/** Only known in-app destinations may survive login/2FA redirects. */
export function safeNext(value: string | string[] | null | undefined) {
  return typeof value === "string" &&
    (value === "/app/tv" ||
      /^\/invite\/[a-zA-Z0-9_-]+$/.test(value) ||
      /^\/moments\/[a-f0-9-]{36}$/.test(value))
    ? value
    : "/app";
}

export function authLink(
  path: "/login" | "/register" | "/security",
  next: string,
) {
  return next === "/app" ? path : `${path}?next=${encodeURIComponent(next)}`;
}
