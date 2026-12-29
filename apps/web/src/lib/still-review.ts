import { detailPositions } from "../../../../services/recognition/frame-sample";
import type { IdentityRecognition, ReviewPreview } from "./types";

export type StillChoice = { target: string; petId: string | null };

// This key pins both the displayed image and the decision to the same sampled
// frame and subject even if another worker reprocesses the same recording.
export function targetKey(preview: ReviewPreview) {
  return [preview.phase, preview.frame, ...preview.box].join("_");
}

export function frameTime(preview: ReviewPreview, duration: number) {
  const seconds =
    preview.phase === "detail"
      ? ((detailPositions[preview.frame] + 0.5) * duration) / 48
      : (preview.frame + (preview.phase === "middle" ? 0.5 : 0)) *
        Math.max(0.5, duration / 12);
  const t = Math.max(0, Math.min(duration - 1, Math.floor(seconds)));
  return Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0");
}

export function reviewTarget(recognition?: IdentityRecognition | null) {
  const matches = recognition?.matches;
  if (
    recognition?.status !== "matched" ||
    !matches?.length ||
    !matches.every((m) => m.preview)
  )
    return;
  const first = matches[0];
  const preview = first.preview!;
  const key = targetKey(preview);
  if (matches.slice(1).some((m) => targetKey(m.preview!) === key)) return;
  return { key, preview, petId: first.petId };
}

export function decideStill(current: IdentityRecognition, choice: StillChoice) {
  const target = reviewTarget(current);
  if (!target || target.key !== choice.target) return;
  const remaining = current.matches.slice(1);
  const stillLabels = [...(current.stillLabels ?? [])];
  if (choice.petId)
    stillLabels.push({ petId: choice.petId, preview: target.preview });
  const confirmed = Array.from(new Set(stillLabels.map((l) => l.petId)));
  // Another subject is a separate decision. A retry may only propose a
  // different identity for this crop, never overwrite a reviewed subject.
  const retry = !remaining.length && !confirmed.length && !choice.petId;
  const next: IdentityRecognition = {
    ...current,
    trainingState: undefined,
    matches: remaining,
    status: remaining.length ? "matched" : "uncertain",
    reason: remaining.length
      ? "Remaining guesses await review."
      : retry
        ? "Looking for a different match."
        : "Still review complete.",
    ...(stillLabels.length ? { stillLabels } : {}),
    ...(retry
      ? {
          retryRequested: true,
          retryPreview: target.preview,
          excludedPetIds: Array.from(
            new Set([...(current.excludedPetIds ?? []), target.petId]),
          ),
        }
      : {}),
  };
  return { recognition: next, confirmed, retry };
}

// A centre-to-edge swipe should clear the entire card, even when the last
// touch arrives a few pixels inside the screen. Only release commits an answer.
export function swipeProgress(dx: number, dy: number, width: number) {
  if (
    !Number.isFinite(dx + dy + width) ||
    width <= 0 ||
    Math.abs(dx) < Math.abs(dy) * 2
  )
    return 0;
  return Math.max(-1, Math.min(1, dx / (width * 0.46)));
}

export function swipeDecision(dx: number, dy: number, width: number) {
  if (
    Math.abs(dx) < Math.min(100, width * 0.38) ||
    !swipeProgress(dx, dy, width)
  )
    return null;
  return dx > 0 ? "confirm" : "reject";
}

// Keep the answer visible for a beat even on an immediate local response.
export const swipeHintIdleMs = 6000;
export const swipeExitMs = 160;
export function showSwipeAnswer() {
  return new Promise<void>((resolve) => setTimeout(resolve, swipeExitMs + 100));
}

// A portrait crop may widen to fit a long animal. Never cut away part of
// the winner to force a portrait aspect ratio or amplify a tiny detection.
export function animalRegion(box: number[], width: number, height: number) {
  if (box.length !== 4 || !box.every(Number.isFinite)) return;
  const [x, y, r, b] = box;
  const left = Math.max(x, 0),
    top = Math.max(y, 0),
    right = Math.min(width, r),
    bottom = Math.min(height, b);
  const w = right - left,
    h = bottom - top;
  if (w < 48 || h < 48 || Math.max(w, h) < 110) return;
  const cropHeight = Math.min(
    height,
    Math.ceil(Math.max(h * 1.6, w * 1.6, height * 0.82, 240)),
  );
  const cropWidth = Math.min(
    width,
    Math.ceil(Math.max(w * 1.65, cropHeight * 0.94, width * 0.55, 180)),
  );
  return {
    left: Math.min(
      width - cropWidth,
      Math.max(0, Math.round((right + left - cropWidth) / 2)),
    ),
    top: Math.min(
      height - cropHeight,
      Math.max(0, Math.round((bottom + top - cropHeight) / 2)),
    ),
    width: cropWidth,
    height: cropHeight,
  };
}

// A fixed review surface uses the largest slice of the original scene that
// fills it. Starting from the detector crop here would zoom in a second time.
function reviewWindow(
  box: number[],
  width: number,
  height: number,
  viewAspect: number,
  scene: boolean,
) {
  const fit = scene ? Math.max : Math.min;
  const w = fit(width, height * viewAspect);
  const h = fit(height, width / viewAspect);
  const origin = (start: number, end: number, size: number, span: number) => {
    if (scene) return (size - span) / 2;
    const center = (Math.max(0, start) + Math.min(size, end)) / 2;
    return Math.max(0, Math.min(size - span, center - span / 2));
  };
  return {
    left: origin(box[0], box[2], width, w),
    top: origin(box[1], box[3], height, h),
    width: w,
    height: h,
  };
}

// The recognition worker scales every sample to 960px wide. Use the actual
// aspect ratio to support both widescreen and taller cameras. The photo and
// the box share the same viewport, but the outline is drawn in display units.
export function reviewLayout(
  box: number[],
  aspect: number,
  scene: boolean,
  viewAspect?: number,
) {
  if (
    !Number.isFinite(aspect) ||
    aspect <= 0 ||
    (viewAspect !== undefined &&
      (!Number.isFinite(viewAspect) || viewAspect <= 0)) ||
    box.length !== 4 ||
    !box.every(Number.isFinite)
  )
    return;
  const width = 960,
    height = Math.round(width / aspect);
  if (height < 1 || !Number.isSafeInteger(height)) return;
  const crop =
    viewAspect === undefined
      ? animalRegion(box, width, height)
      : reviewWindow(box, width, height, viewAspect, scene);
  const region =
    (viewAspect !== undefined || !scene) && crop
      ? crop
      : { left: 0, top: 0, width, height };
  const [l, t, r, b] = box;
  const left = Math.max(0, l, region.left),
    top = Math.max(0, t, region.top);
  const right = Math.min(width, r, region.left + region.width),
    bottom = Math.min(height, b, region.top + region.height);
  if (right - left < 3 || bottom - top < 3) return;
  function frame(x: number, y: number, w: number, h: number) {
    const pct = (v: number): `${number}%` => `${v * 100}%`;
    return {
      left: pct((x - region.left) / region.width),
      top: pct((y - region.top) / region.height),
      width: pct(w / region.width),
      height: pct(h / region.height),
    };
  }
  return {
    aspect: region.width / region.height,
    photo: frame(0, 0, width, height),
    outline: frame(left, top, right - left, bottom - top),
    canZoom: !!crop && (crop.width !== width || crop.height !== height),
  };
}
