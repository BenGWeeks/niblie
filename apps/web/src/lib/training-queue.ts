import type { Translate } from "./language";
import { reviewTarget } from "./still-review";
import { needsIdentityReview, needsTraining } from "./moment-activity";
import { confirmedAnimalIds, momentAnimalIds, type Recording } from "./types";

// A dated queue contains the whole day. All dates uses a bounded page with
// its true count. A cursor after the last skipped clip is stable across edits.
export function trainingQueue(
  records: Recording[],
  skipped: string[],
  total?: number,
) {
  const suggestions = records
    .filter(needsTraining)
    .sort((a, b) => Number(isRetry(a)) - Number(isRetry(b)));
  const shown = suggestions.filter((r) => !skipped.includes(r.id));
  const remaining =
    (total ?? suggestions.length) - suggestions.length + shown.length;
  const last = suggestions.at(-1);
  const older =
    last && remaining > shown.length
      ? `&beforeTime=${Date.parse(last.startedAt)}&beforeId=${encodeURIComponent(last.id)}${isRetry(last) ? "&beforeRetry=1" : ""}`
      : "";
  return { shown, remaining, older };
}

export function isRetry(clip: Recording) {
  return !!clip.recognition?.excludedPetIds?.length;
}
export function reviewEvidence(clip: Recording, tr?: Translate) {
  const result = clip.recognition;
  const target = reviewTarget(result);
  const match =
    result && (target || result.matches.length === 1)
      ? result.matches[0]
      : undefined;
  if (!match || !needsIdentityReview(clip)) return;
  const canCrop = !!target;
  const score =
    Number.isFinite(match.similarity) &&
    match.similarity >= 0 &&
    match.similarity <= 1
      ? (tr?.("Visual match {0} / 1", match.similarity.toFixed(2)) ??
        "Visual match " + match.similarity.toFixed(2) + " / 1")
      : "";
  const detector = canCrop ? match.preview?.detectionScore : undefined;
  const detection =
    typeof detector === "number" && detector >= 0 && detector <= 1
      ? (tr?.("Animal detection {0}%", Math.round(detector * 100)) ??
        "Animal detection " + Math.round(detector * 100) + "%")
      : "";
  return {
    canCrop,
    target,
    score,
    detection,
    frames: match.frames,
    retry: isRetry(clip),
  };
}
export function trainingExpectation(clip: Recording) {
  return {
    expectedGuess: {
      version: clip.recognition?.referenceVersion ?? null,
      petIds: clip.recognition?.matches.map((m) => m.petId) ?? [],
    },
  };
}

export function skipRequest(clip: Recording) {
  return {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...trainingExpectation(clip),
      skip: true,
      target: reviewTarget(clip.recognition)?.key ?? null,
    }),
  };
}

export const suggestionsPath = "/api/v1/recordings?suggestions=1&discovery=1";

// Send only the decision the reviewer saw. An old machine guess may still
// be present on a manually labelled moment and must never trump that review.
export function reviewExpectation(clip: Recording) {
  return needsIdentityReview(clip) && !clip.recognition?.stillLabels?.length
    ? {
        expectedGuess: {
          version: clip.recognition?.referenceVersion ?? null,
          petIds: momentAnimalIds(clip),
        },
      }
    : {
        expectedReview: {
          reviewedAt: clip.identityReviewedAt ?? null,
          petIds: confirmedAnimalIds(clip),
          animalReview: clip.animalReview ?? "unidentified",
        },
      };
}

export type ReviewUndo = { id: string; token: string };
export function undoRequest(undo: ReviewUndo) {
  return {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ undo: undo.token }),
  };
}
