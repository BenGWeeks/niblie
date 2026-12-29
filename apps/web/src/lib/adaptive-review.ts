import type { IdentityRecognition } from "./types";
// Stable across reprocessing. IDs are random UUIDs. Keep about 1 in 10 for audit.
export function needsAudit(id: string) {
  const bucket = Number.parseInt(id.slice(0, 4), 16);
  return !Number.isFinite(bucket) || bucket < 6554;
}

export function canSetAside(id: string, r: IdentityRecognition) {
  const m = r.matches[0];
  return (
    r.status === "matched" &&
    r.matches.length === 1 &&
    r.maxVisibleAnimals === 1 &&
    !!r.appearanceChecked &&
    !!r.presenceVerified &&
    !r.excludedPetIds?.length &&
    !r.stillLabels?.length &&
    !r.retryPreview &&
    !!m.preview &&
    m.preview.detectionScore >= 0.9 &&
    m.frames >= 4 &&
    m.support >= 3 &&
    m.margin >= 0.18 &&
    m.similarity >= 0.8 &&
    !needsAudit(id)
  );
}

export function classifyReview(
  id: string,
  result: IdentityRecognition,
): IdentityRecognition {
  return canSetAside(id, result)
    ? { ...result, trainingState: "confident" }
    : result;
}
