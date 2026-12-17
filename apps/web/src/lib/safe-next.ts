/** Only known in-app destinations may survive login/2FA redirects. */
export function safeNext(value: string | null | undefined) {
  return value &&
    (/^\/invite\/[a-zA-Z0-9_-]+$/.test(value) ||
      /^\/moments\/[a-f0-9-]{36}$/.test(value))
    ? value
    : "/app";
}
