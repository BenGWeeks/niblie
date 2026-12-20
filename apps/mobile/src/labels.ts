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

export function playbackTime(seconds: number) {
  const value = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return Math.floor(value / 60) + ":" + String(value % 60).padStart(2, "0");
}

export function scrubTime(x: number, width: number, duration: number) {
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(width) ||
    !Number.isFinite(duration) ||
    width <= 0 ||
    duration <= 0
  )
    return 0;
  return Math.max(0, Math.min(duration, (x / width) * duration));
}

// Keep the drag anchored to the track that received the first touch.
// Descendant positions and the thumb itself change during the gesture.
export type ScrubTrack = { left: number; width: number; duration: number };
export function scrubAt(track: ScrubTrack, pageX: number) {
  return scrubTime(pageX - track.left, track.width, track.duration);
}

// Android returns to idle when the loaded clip reaches its last frame.
export function canScrub(status: string, loadedSeconds: number, width: number) {
  return (
    (status === "readyToPlay" || status === "idle") &&
    Number.isFinite(loadedSeconds) &&
    loadedSeconds > 0 &&
    width > 0
  );
}

// Seek on touch-down, then coalesce rapid moves. Always deliver the last
// preview if the finger stops between updates. Release owns the final seek.
export function scrubPreview(seek: (seconds: number) => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let latest: number | undefined;
  function flush() {
    timer = undefined;
    if (latest === undefined) return;
    const target = latest;
    latest = undefined;
    timer = setTimeout(flush, 125);
    seek(target);
  }
  return {
    move(seconds: number) {
      latest = seconds;
      if (timer === undefined) flush();
    },
    cancel() {
      clearTimeout(timer);
      timer = undefined;
      latest = undefined;
    },
  };
}
