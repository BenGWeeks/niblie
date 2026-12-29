import { reviewTarget, targetKey } from "./still-review";
import type { IdentityRecognition, ReviewPreview } from "./types";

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

export function skipReview(r: IdentityRecognition, attempt: string) {
  const target = reviewTarget(r);
  // A negative vote pins the next guess to a crop. Never move a human label.
  if (
    r.stillLabels?.length ||
    r.retryPreview ||
    r.excludedPetIds?.length ||
    r.recoveryId ||
    r.trainingState === "deferred"
  )
    return;
  const skipped = [...(r.skippedPreviews ?? [])];
  if (target) skipped.push(target.preview);
  return {
    ...r,
    skippedPreviews: skipped,
    trainingState: "deferred" as const,
    ...(skipped.length < 3
      ? { retryRequested: true, recoveryId: attempt }
      : {}),
  };
}

export function classifyReview(
  id: string,
  result: IdentityRecognition,
  skipped?: ReviewPreview[],
): IdentityRecognition {
  const match = reviewTarget(result);
  if (
    skipped &&
    (!match ||
      skipped.length >= 3 ||
      skipped.some((p) => targetKey(p) === match.key))
  )
    return { ...result, skippedPreviews: skipped, trainingState: "deferred" };
  return {
    ...result,
    ...(skipped ? { skippedPreviews: skipped } : {}),
    ...(canSetAside(id, result) ? { trainingState: "confident" as const } : {}),
  };
}
