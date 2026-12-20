import { readFile } from "node:fs/promises";
import { z } from "zod";

const detailInput = z.object({
  ip: z.string().optional(),
  firmware: z.string().optional(),
  hardwareVersion: z.string().optional(),
  capturedAt: z.string().optional(),
  online: z.boolean().optional(),
  nextFeedingTime: z.string().optional(),
  nextFeedingQuantity: z.number().optional(),
  portionUnit: z.string().optional(),
  feedingPlans: z
    .array(
      z.object({
        label: z.string().max(80),
        time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
        days: z
          .array(z.enum(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]))
          .max(7),
        amount: z.number().min(0).max(1000),
        unit: z.string().max(40),
      }),
    )
    .max(48)
    .optional(),
  scheduleSource: z.enum(["petlibro-app-read-only"]).optional(),
  latestFeed: z
    .object({
      time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
      status: z.enum(["failed", "success"]),
    })
    .optional(),
});

// Read one snapshot for all devices. Callers supply only household-scoped IDs.
export async function readDeviceDetails() {
  const path = process.env.DEVICE_DETAILS_FILE;
  const text = path
    ? await readFile(/* turbopackIgnore: true */ path, "utf8").catch(() => null)
    : null;
  return parseDeviceDetails(text);
}

export function parseDeviceDetails(text: string | null) {
  let rows: Record<string, unknown> = {};
  if (text) {
    try {
      const data: unknown = JSON.parse(text);
      if (data && typeof data === "object" && !Array.isArray(data))
        rows = data as Record<string, unknown>;
      else throw Error();
    } catch {
      // Never log private feed data or the file path.
      console.warn(
        "Device details unavailable. Keeping independent feeding alerts.",
      );
    }
  }
  return (id: string) => detailInput.safeParse(rows[id]).data ?? {};
}
