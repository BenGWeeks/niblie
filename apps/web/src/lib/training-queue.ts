import { needsIdentityReview } from "./moment-activity";
import { confirmedAnimalIds, momentAnimalIds, type Recording } from "./types";

// A dated queue contains the whole day. All dates uses a bounded page with
// its true count. A cursor after the last skipped clip is stable across edits.
export function trainingQueue(
  records: Recording[],
  skipped: string[],
  total?: number,
) {
  const suggestions = records.filter(needsIdentityReview);
  const shown = suggestions.filter((r) => !skipped.includes(r.id));
  const remaining =
    (total ?? suggestions.length) - suggestions.length + shown.length;
  const last = suggestions.at(-1);
  const older =
    last && remaining > shown.length
      ? `&beforeTime=${Date.parse(last.startedAt)}&beforeId=${encodeURIComponent(last.id)}`
      : "";
  return { shown, remaining, older };
}

export const suggestionsPath = "/api/v1/recordings?suggestions=1";

// Send only the decision the reviewer saw. An old machine guess may still
// be present on a manually labelled moment and must never trump that review.
export function reviewExpectation(clip: Recording) {
  return needsIdentityReview(clip)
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
