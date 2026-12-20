import type { Device, Recording } from "./api";
import { confirmedAnimalIds, momentAnimalIds } from "../../web/src/lib/types";
import { reviewExpectation } from "../../web/src/lib/training-queue";
export { reviewExpectation };

export function cameraMode(device: Device) {
  if (device.enabled === false || !device.kind.includes("camera")) return null;
  if (device.homeAssistantEntityId) return "snapshot";
  return device.streamKey ? "live" : null;
}

export function identity(clip: Recording) {
  const confirmed = confirmedAnimalIds(clip);
  const ids = momentAnimalIds(clip);
  const { expectedGuess } = reviewExpectation(clip);
  return {
    confirmed,
    expectedGuess,
    ids,
    status: confirmed.length
      ? "Confirmed"
      : ids.length
        ? "AI suggestion"
        : clip.animalReview === "none"
          ? "No animals"
          : "Unidentified",
  };
}

export function swipeDecision(dx: number, dy: number) {
  if (Math.abs(dx) < 100 || Math.abs(dx) < Math.abs(dy) * 2) return null;
  return dx > 0 ? "confirm" : "reject";
}

export function playbackTime(seconds: number) {
  const value = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return Math.floor(value / 60) + ":" + String(value % 60).padStart(2, "0");
}

export function scrubTime(x: number, width: number, duration: number) {
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(duration) ||
    width <= 0 ||
    duration <= 0
  )
    return 0;
  return Math.max(0, Math.min(duration, (x / width) * duration));
}
