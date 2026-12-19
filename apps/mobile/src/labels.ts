import type { Device, Recording } from "./api";

export function cameraMode(device: Device) {
  if (device.enabled === false || !device.kind.includes("camera")) return null;
  if (device.homeAssistantEntityId) return "snapshot";
  return device.streamKey ? "live" : null;
}

export function identity(clip: Recording) {
  const confirmed = clip.petIds?.length
    ? clip.petIds
    : clip.petId
      ? [clip.petId]
      : [];
  const suggestion =
    !confirmed.length &&
    !clip.identityReviewedAt &&
    clip.animalReview !== "none" &&
    clip.recognition?.status === "matched" &&
    clip.recognition.matches.length
      ? clip.recognition
      : null;
  const expectedGuess = suggestion
    ? {
        version: suggestion.referenceVersion ?? null,
        petIds: suggestion.matches.map((m) => m.petId),
      }
    : undefined;
  return {
    confirmed,
    expectedGuess,
    ids: expectedGuess?.petIds ?? confirmed,
    status: confirmed.length
      ? "Confirmed"
      : suggestion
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
