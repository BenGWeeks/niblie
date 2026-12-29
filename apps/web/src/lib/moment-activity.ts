import { confirmedAnimalIds, momentAnimalIds, type Recording } from "./types";

import { cameraKindsFor, type CameraKind } from "./camera-events";

/** A pending still for a second pet stays in Training after the first pet
 * is confirmed. Never show it as an unmarked sighting on that pet's profile. */
export function petProfileMoments(clips: Recording[], petId: string) {
  return clips.filter(
    (clip) =>
      confirmedAnimalIds(clip).includes(petId) ||
      (hasSuggestedIdentity(clip) &&
        needsIdentityReview(clip) &&
        momentAnimalIds(clip).includes(petId)),
  );
}

export function eventKind(r: Recording): CameraKind | "feed" {
  return r.source === "scheduled-feed" || r.source === "scheduled-feed-window"
    ? "feed"
    : cameraKindsFor(r)[0]!;
}

/** A single recording can contain several subjects. Never count it twice in All events. */
export function matchesEvent(r: Recording, kind: string) {
  if (eventKind(r) === "feed") return kind === "feed";
  return cameraKindsFor(r).some((subject) => subject === kind);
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
  if (r.groupedForTraining) return false;
  return (
    r.recognition?.status === "matched" &&
    (hasSuggestedIdentity(r) ||
      (!!r.recognition.stillLabels?.length &&
        !!r.recognition.matches.length &&
        r.animalReview !== "none"))
  );
}

export function needsTraining(r: Recording) {
  return (
    (!r.recognition?.trainingState && needsIdentityReview(r)) ||
    (!!r.identifyAnimal &&
      r.recognition?.status === "uncertain" &&
      !r.identityReviewedAt &&
      !r.petId &&
      !r.petIds?.length &&
      r.animalReview === "unidentified")
  );
}
