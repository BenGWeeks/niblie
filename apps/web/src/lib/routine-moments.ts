import type { Recording, IdentityRecognition } from "./types";

export type RoutineRule = { petIds: string[]; minutes: 15 | 30 | 60 };

// Capture the rule at registration. Never apply shorter retention retroactively.
export function routineMatch(
  rule: RoutineRule | null,
  result: IdentityRecognition,
) {
  const ids = new Set(result.matches.map((m) => m.petId));
  return (
    !!rule &&
    result.status === "matched" &&
    result.appearanceChecked === true &&
    result.allDetectionsMatched === true &&
    result.presenceVerified !== false &&
    ids.size > 0 &&
    ids.size === result.maxVisibleAnimals &&
    !result.excludedPetIds?.length &&
    !result.retryPreview &&
    !result.stillLabels?.length &&
    [...ids].every((id) => rule.petIds.includes(id))
  );
}

// Unknown activity can be grouped, but only fully matched clips expire early.
export function groupedActivity(clip: Recording) {
  if (
    !clip.routineRule ||
    clip.reviewed ||
    clip.identityReviewedAt ||
    clip.petId ||
    clip.petIds?.length ||
    clip.animalReview === "none" ||
    clip.protectedActivity ||
    clip.estimatedGrams != null ||
    clip.frameLabels?.some((f) => f.source === "human") ||
    clip.cameraEvents?.some((k) => k === "person" || k === "vehicle") ||
    !["animal-camera", "motion-camera"].includes(clip.source)
  )
    return false;
  return !clip.recognition?.matches.length || !!clip.routineMatch;
}

export function compactMoments(clips: Recording[]) {
  const buckets = new Map<string, Recording>();
  for (const clip of clips) {
    if (!groupedActivity(clip)) continue;
    const minutes = clip.routineRule!.minutes;
    const key = JSON.stringify([
      clip.deviceId,
      minutes,
      Math.floor(Date.parse(clip.startedAt) / (minutes * 60000)),
    ]);
    const current = buckets.get(key);
    if (!current || (clip.routineMatch && !current.routineMatch))
      buckets.set(key, clip);
  }
  const keep = new Set(buckets.values());
  return clips.filter((c) => keep.has(c) || !groupedActivity(c));
}
