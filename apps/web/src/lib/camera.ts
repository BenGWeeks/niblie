import { and, eq } from "drizzle-orm";
import { db } from "./db";
import { devices } from "./schema";
import { household, HttpError } from "./access";
import { requireCameraBinding } from "./camera-binding";
export async function camera(request: Request, id: string) {
  const { householdId, session } = await household(request.headers);
  const [device] = await db
    .select()
    .from(devices)
    .where(and(eq(devices.id, id), eq(devices.householdId, householdId)));
  if (
    !device ||
    !device.enabled ||
    (!device.streamKey && !device.homeAssistantEntityId) ||
    !device.kind.includes("camera")
  )
    throw new HttpError(404, "Camera not configured.");
  if (device.streamKey) requireCameraBinding(device.streamKey, householdId);
  return { device, viewer: session.id };
}
export async function bridge(
  path: string,
  init?: RequestInit,
  continuous = false,
) {
  const base = process.env.CAMERA_BRIDGE_URL;
  if (!base)
    throw new HttpError(
      503,
      "Connect your local camera bridge in the server configuration.",
    );
  try {
    const response = await fetch(new URL(path, base), {
      ...init,
      cache: "no-store",
      redirect: "error",
      // Continuous video owns a stall watchdog and an idle timeout.
      signal:
        continuous && init?.signal
          ? init.signal
          : init?.signal
            ? AbortSignal.any([init.signal, AbortSignal.timeout(15_000)])
            : AbortSignal.timeout(15_000),
      headers: {
        ...init?.headers,
        ...(process.env.CAMERA_BRIDGE_TOKEN
          ? { Authorization: `Bearer ${process.env.CAMERA_BRIDGE_TOKEN}` }
          : {}),
      },
    });
    if (!response.ok)
      throw new HttpError(502, "The camera bridge could not open this camera.");
    return response;
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(
      503,
      "The camera bridge is unavailable. Check its connection.",
    );
  }
}
