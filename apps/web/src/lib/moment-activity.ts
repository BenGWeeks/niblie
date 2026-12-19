import { momentAnimalIds, type Recording } from "./types";

export function eventKind(r: Recording) {
  return r.source === "scheduled-feed" || r.source === "scheduled-feed-window"
    ? "feed"
    : r.animalReview !== "none" &&
        (r.source === "animal-camera" || momentAnimalIds(r).length)
      ? "animal"
      : "motion";
}

export function hasSuggestedIdentity(r: Recording) {
  return (
    !r.identityReviewedAt &&
    !r.petId &&
    !r.petIds?.length &&
    r.animalReview !== "none" &&
    !!r.recognition?.matches.length
  );
}

/** Home counts the same pending guesses that Training offers for review. */
export function needsIdentityReview(r: Recording) {
  return hasSuggestedIdentity(r) && r.recognition?.status === "matched";
}
