// Only these app-generated validation errors contain translation keys.
export class ServerSetupError extends Error {}

// Neither an invitation path nor credentials belong in a stored server address.
export function serverOrigin(value: string, allowHttp: boolean) {
  const input = value.trim();
  let url: URL;
  try {
    url = new URL(input.includes("://") ? input : "https://" + input);
  } catch {
    throw new ServerSetupError("Enter your Niblie server address.");
  }
  if (
    !url.hostname ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/"
  )
    throw new ServerSetupError(
      "Enter only your server address, without a path or login details.",
    );
  if (url.protocol !== "https:" && !(url.protocol === "http:" && allowHttp))
    throw new ServerSetupError("Use an HTTPS server address.");
  return url.origin;
}

export function initialServer(
  saved: string | null,
  configured: string | undefined,
  allowHttp: boolean,
  debug = false,
) {
  const value = saved ?? configured;
  if (!value) return "";
  try {
    // A developer may point Metro at a local server from an ignored .env.
    // A saved address and user-entered origins still use the native policy.
    const localDebug =
      debug &&
      !saved &&
      /^http:\/\//i.test(value) &&
      /^(?:localhost|\[::1\]|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+)$/.test(
        new URL(value).hostname,
      );
    return serverOrigin(value, allowHttp || localDebug);
  } catch {
    // Ask for a new address instead of silently sending a session elsewhere.
    return "";
  }
}
