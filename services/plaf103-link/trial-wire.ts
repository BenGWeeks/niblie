// Shared by Niblie and the separate supervised runner. Node built-ins only.
import { createHmac } from "node:crypto";

export type Trial = { key: string; starts: number; expires: number };
export const trialCommand = "NIBLIE_ONE_PORTION_V1";

export function validTrial(value: unknown): value is Trial {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const t = value as Trial;
  return (
    Object.keys(t).length === 3 &&
    typeof t.key === "string" &&
    /^[a-f0-9]{64}$/.test(t.key) &&
    Number.isSafeInteger(t.starts) &&
    t.starts > 0 &&
    Number.isSafeInteger(t.expires) &&
    t.expires > t.starts &&
    t.expires - t.starts <= 10 * 60_000
  );
}

export function trialOpen(trial: Trial, now: number) {
  return validTrial(trial) && now >= trial.starts && now < trial.expires;
}

// Home Assistant adds its own msgId and ts. Bind the independent issue
// time to this exact claim so changing those outer fields cannot refresh it.
export function signedPortion(
  trial: Trial,
  target: string,
  request: string,
  issued: number,
) {
  if (
    !trialOpen(trial, issued) ||
    !/^[0-9a-f]{32}$/.test(target) ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
      request,
    )
  )
    throw new Error("Invalid supervised request");
  const signature = createHmac("sha256", Buffer.from(trial.key, "hex"))
    .update(
      JSON.stringify([
        trialCommand,
        "PLAF103",
        target,
        trial.starts,
        trial.expires,
        request,
        issued,
        1,
      ]),
    )
    .digest("hex");
  return { request, issued, signature };
}
