import type { IdentityRecognition, ReviewPreview } from "./types";

export type StillChoice = { target: string; petId: string | null };

// This key pins both the displayed image and the decision to the same sampled
// frame and subject even if another worker reprocesses the same recording.
export function targetKey(preview: ReviewPreview) {
  return [preview.phase, preview.frame, ...preview.box].join("_");
}

export function frameTime(preview: ReviewPreview, duration: number) {
  const seconds =
    (preview.frame + (preview.phase === "middle" ? 0.5 : 0)) *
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
