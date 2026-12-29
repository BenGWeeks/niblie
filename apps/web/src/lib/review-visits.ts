import { and, desc, eq, sql } from "drizzle-orm";
import { recordings } from "./schema";
import type { db } from "./db";
import type { IdentityRecognition } from "./types";

export type ReviewClip = Pick<
  typeof recordings.$inferSelect,
  | "id"
  | "startedAt"
  | "deviceId"
  | "recognition"
  | "petId"
  | "petIds"
  | "animalReview"
  | "identityReviewedAt"
>;
function single(clip: ReviewClip) {
  const r: (IdentityRecognition & { trainingState?: string }) | null =
    clip.recognition;
  if (
    !r ||
    r.maxVisibleAnimals !== 1 ||
    r.trainingState ||
    r.excludedPetIds?.length ||
    r.retryRequested ||
    r.retryPreview ||
    clip.animalReview === "none"
  )
    return;
  if (clip.identityReviewedAt) {
    const label = r.stillLabels?.[0];
    if (
      !label ||
      r.stillLabels?.length !== 1 ||
      r.matches.length ||
      clip.petIds.length !== 1 ||
      clip.petIds[0] !== label.petId
    )
      return;
    return { ...label, verified: true };
  }
  const m = r.matches[0];
  if (
    clip.petId ||
    clip.petIds.length ||
    r.stillLabels?.length ||
    r.status !== "matched" ||
    r.matches.length !== 1 ||
    !m?.preview
  )
    return;
  return { petId: m.petId, preview: m.preview, verified: false };
}
function similar(a: number[], b: number[]) {
  const area = ([l, t, r, d]: number[]) => (r - l) * (d - t);
  const intersection =
    Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) *
    Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  return intersection / (area(a) + area(b) - intersection) >= 0.35;
}

// Input is chronological (newest first). Always compare with the first
// subject and time so a constant stream cannot become one endless visit.
export function repeatedReviews(rows: ReviewClip[]) {
  type Subject = NonNullable<ReturnType<typeof single>>;
  type Candidate = Subject & { id: string };
  const visits = new Map<
    string,
    { time: number; first: Subject; best: Candidate }
  >();
  const hidden = new Set<string>();
  for (const row of rows) {
    const match = single(row);
    if (!match) {
      visits.delete(row.deviceId);
      continue;
    }
    const candidate = { ...match, id: row.id };
    const visit = visits.get(row.deviceId);
    const time = row.startedAt.getTime();
    if (
      !visit ||
      Math.abs(visit.time - time) > 120000 ||
      match.petId !== visit.first.petId ||
      !similar(match.preview.box, visit.first.preview.box) ||
      !similar(match.preview.box, visit.best.preview.box)
    ) {
      visits.set(row.deviceId, { time, first: match, best: candidate });
      continue;
    }
    if (
      !visit.best.verified &&
      (match.verified ||
        match.preview.detectionScore > visit.best.preview.detectionScore)
    ) {
      hidden.add(visit.best.id);
      visit.best = candidate;
    } else if (!match.verified) hidden.add(row.id);
  }
  return hidden;
}

// Bound the work on very large archives. Older items remain available.
// The exclusion runs before pagination and count, without modifying rows.
// The list always refreshes grouping. Claim heartbeats can reuse only the
// hidden IDs briefly. Eligibility and household membership are checked live.
const recent = new Map<string, { at: number; hidden: Set<string> }>();
export async function visitFilter(
  writer: typeof db,
  householdId: string,
  renewal = false,
) {
  const {
    id,
    startedAt,
    deviceId: camera,
    recognition,
    petId,
    petIds,
    animalReview,
    identityReviewedAt,
  } = recordings;
  const cached = recent.get(householdId);
  const filter = (hidden: Set<string>) =>
    hidden.size
      ? sql`${id} not in (select value from json_each(${JSON.stringify([...hidden])}))`
      : undefined;
  if (renewal && cached && Date.now() - cached.at < 60000)
    return filter(cached.hidden);
  const rows = await writer
    .select({
      id,
      startedAt,
      deviceId: camera,
      recognition,
      petId,
      petIds,
      animalReview,
      identityReviewedAt,
    })
    .from(recordings)
    .where(and(eq(recordings.householdId, householdId)))
    .orderBy(desc(startedAt), desc(id))
    .limit(20000);
  const hidden = repeatedReviews(rows);
  if (recent.size >= 16) recent.clear();
  recent.set(householdId, { at: Date.now(), hidden });
  return filter(hidden);
}
