import type { Device } from "./api";
import type { DateFormats } from "./dates";
import { cameraMode } from "./labels";
import {
  feederControlNote,
  supportsLocalFeeding,
  type FeedReport,
  type ScheduleSnapshot,
} from "../../web/src/lib/manual-feed";
import { readingPeriod } from "../../web/src/lib/reading-time";

export type DeviceDetails = ScheduleSnapshot & {
  firmware: string | null;
  hardwareVersion: string | null;
  online: boolean | null;
  latestFeed: FeedReport | null;
};
export type DeviceResponse = {
  device: Device;
  canManage: boolean;
  details: DeviceDetails;
};

export function deviceCapabilities(device: Device, canManage: boolean) {
  const feeder = device.kind.includes("feeder");
  const camera = device.kind.includes("camera");
  const mode = cameraMode(device);
  const type =
    device.kind === "camera-feeder"
      ? "Camera feeder"
      : feeder
        ? "Feeder"
        : camera
          ? "Camera"
          : device.kind === "fountain"
            ? "Fountain"
            : "Device";
  return {
    type,
    feeder,
    camera,
    mode,
    manual:
      canManage &&
      device.enabled === true &&
      supportsLocalFeeding(device) &&
      device.localFeeding?.supported !== false,
    note: device.localFeeding?.note ?? feederControlNote(device),
  };
}

export function deviceStatus(device: Device, formats: DateFormats) {
  const { mode, camera } = deviceCapabilities(device, false);
  if (!device.enabled) return "Disabled";
  if (camera && !mode) return "Camera not configured";
  if (device.homeAssistantEntityId) {
    if (!device.recordMotion && !device.recordSightings)
      return device.recordedPreview ? "Latest recording only" : "Live only";
    const mode = device.recordMotion
      ? "Motion and animal clips enabled"
      : "Animal clips enabled";
    return (
      mode +
      " · " +
      (device.lastDetectionCheck
        ? "Last checked " + formats.dateTime(device.lastDetectionCheck)
        : "Waiting for the first detection check")
    );
  }
  if (mode) return "Tap the preview to open the camera";
  return null;
}

export type Reading = {
  deviceId: string;
  capturedAt: string | null;
  online: boolean | null;
  stale: boolean;
  waterPercent: number | null;
  todayWaterMl: number | null;
  todayDrinkCount: number | null;
};

export function waterSummary(
  reading: Reading,
  formats: DateFormats,
  now: number,
) {
  const period = readingPeriod(
    reading.capturedAt,
    now,
    formats.timeZone,
    reading.stale || reading.online === false,
  );
  const current = period === "current";
  const count = reading.todayDrinkCount;
  const values = [
    reading.waterPercent != null ? reading.waterPercent + "% tank level" : null,
    reading.todayWaterMl != null
      ? reading.todayWaterMl + " ml drunk" + (current ? " today" : "")
      : null,
    count != null ? count + (count === 1 ? " drink" : " drinks") : null,
  ].filter(Boolean);
  return {
    values: values.join(" · ") || "No water measurements",
    status: [
      reading.online === false
        ? "Offline"
        : current
          ? null
          : "Last saved reading",
      period === "unknown"
        ? "Reading time unknown"
        : formats.dateTime(reading.capturedAt!),
    ]
      .filter(Boolean)
      .join(" · "),
  };
}
