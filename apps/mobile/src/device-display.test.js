import { expect, test } from "bun:test";
import { createFormats } from "./calendar";
import {
  deviceCapabilities,
  deviceStatus,
  waterSummary,
} from "./device-display";

const formats = createFormats({
  dateFormat: "iso",
  clock: "24",
  timeZone: "Europe/London",
});
const feeder = { kind: "feeder", model: "PLAF103", enabled: true };
const camera = { kind: "camera", enabled: true, homeAssistantEntityId: "test" };
const water = {
  waterPercent: 0,
  todayDrinkCount: 0,
  todayWaterMl: 0,
  capturedAt: "2026-06-01T22:59:00Z",
  online: true,
  stale: false,
};
const now = Date.parse("2026-06-01T22:59:55Z");

test("manual feeding is restricted to enabled, supported, manageable feeders", () => {
  expect(deviceCapabilities(feeder, true).manual).toBe(true);
  expect(deviceCapabilities(feeder, false).manual).toBe(false);
  for (const other of [
    { ...feeder, enabled: false },
    { ...feeder, model: "unknown" },
    { ...feeder, localFeeding: { supported: false } },
    { ...feeder, kind: "camera-feeder" },
    { ...feeder, kind: "fountain" },
  ]) {
    expect(deviceCapabilities(other, true).manual).toBe(false);
  }
});
test("camera-feeder previews and schedules stay available without manual feeding", () => {
  const device = {
    kind: "camera-feeder",
    enabled: true,
    model: "PLAF203",
    streamKey: "sample",
  };
  expect(deviceCapabilities(device, true)).toMatchObject({
    feeder: true,
    camera: true,
    mode: "live",
    manual: false,
  });
  expect(
    deviceCapabilities({ ...device, enabled: false }, true).mode,
  ).toBeNull();
  expect(deviceStatus({ ...device, enabled: false }, formats)).toBe("Disabled");
  expect(deviceStatus({ ...device, streamKey: null }, formats)).toBe(
    "Camera not configured",
  );
});
test("recording modes and last check use the account time zone", () => {
  expect(deviceStatus(camera, formats)).toBe("Live only");
  expect(deviceStatus({ ...camera, recordSightings: true }, formats)).toContain(
    "Animal clips enabled",
  );
  expect(
    deviceStatus(
      {
        ...camera,
        recordSightings: true,
        recordMotion: true,
        lastDetectionCheck: water.capturedAt,
      },
      formats,
    ),
  ).toBe("Motion and animal clips enabled · Last checked 2026-06-01, 23:59");
});
test("water readings preserve zero and stop saying today at local midnight", () => {
  expect(waterSummary(water, formats, now).values).toBe(
    "0% tank level · 0 ml drunk today · 0 drinks",
  );
  const previous = waterSummary(water, formats, now + 60000);
  expect(previous.values).not.toContain("today");
  expect(previous.status).toBe("Last saved reading · 2026-06-01, 23:59");
});
test("offline, stale, future and undated readings do not suggest current hydration", () => {
  for (const change of [
    { stale: true },
    { online: false },
    { capturedAt: "2026-06-01T22:59:59Z" },
    { capturedAt: "2026-06-01T22:10:00Z" },
    { capturedAt: null },
  ]) {
    expect(
      waterSummary({ ...water, ...change }, formats, now).values,
    ).not.toContain("today");
  }
  expect(
    waterSummary({ ...water, capturedAt: null }, formats, now).status,
  ).toContain("Reading time unknown");
});
