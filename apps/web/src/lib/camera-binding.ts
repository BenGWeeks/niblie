import { HttpError } from "./access";

/** Only the server operator can assign a physical stream to a household. */
export function requireCameraBinding(streamKey: string, householdId: string) {
  let bindings: unknown;
  try {
    bindings = JSON.parse(process.env.CAMERA_STREAM_BINDINGS ?? "{}");
  } catch {
    throw new HttpError(503, "Camera pairing configuration is unavailable.");
  }
  if (
    !bindings ||
    typeof bindings !== "object" ||
    Array.isArray(bindings) ||
    (bindings as Record<string, unknown>)[streamKey] !== householdId
  )
    throw new HttpError(
      403,
      "This camera has not been paired with your household.",
    );
}
