import type { Device, Recording } from "./api";
import { confirmedAnimalIds, momentAnimalIds } from "../../web/src/lib/types";
import { needsIdentityReview } from "../../web/src/lib/moment-activity";

export function cameraMode(device: Device) {
  if (device.enabled === false || !device.kind.includes("camera")) return null;
  if (device.homeAssistantEntityId) return "snapshot";
  return device.streamKey ? "live" : null;
}

export function identity(clip: Recording) {
  const confirmed = confirmedAnimalIds(clip);
  const ids = momentAnimalIds(clip);
  const suggestion = needsIdentityReview(clip) ? clip.recognition : null;
  const expectedGuess = suggestion
    ? {
        version: suggestion.referenceVersion ?? null,
        petIds: ids,
      }
    : undefined;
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
