import { and, eq, getTableColumns, isNull, ne, sql } from "drizzle-orm";
import { recordings } from "./schema";

// Match needsIdentityReview, including manual "no animals" decisions.
export const pendingGuess = and(
  isNull(recordings.identityReviewedAt),
  isNull(recordings.petId),
  ne(recordings.animalReview, "none"),
  sql`json_array_length(${recordings.petIds}) = 0`,
  sql`json_extract(${recordings.recognition}, '$.status') = 'matched'`,
  sql`json_array_length(${recordings.recognition}, '$.matches') > 0`,
);

// SQLite stores JSON as text. Preserve its actual bytes for the atomic
// compare-and-set, including whitespace and numeric precision from importers.
export const reviewFields = {
  ...getTableColumns(recordings),
  rawRecognition: sql<string | null>`${recordings.recognition}`,
  rawPetIds: sql<string>`${recordings.petIds}`,
};
export function unchangedLabels(
  clip: typeof recordings.$inferSelect & {
    rawRecognition: string | null;
    rawPetIds: string;
  },
) {
  return and(
    eq(recordings.id, clip.id),
    eq(recordings.householdId, clip.householdId),
    eq(recordings.animalReview, clip.animalReview),
    clip.petId ? eq(recordings.petId, clip.petId) : isNull(recordings.petId),
    sql`${recordings.petIds} = ${clip.rawPetIds}`,
    clip.identityReviewedAt
      ? eq(recordings.identityReviewedAt, clip.identityReviewedAt)
      : isNull(recordings.identityReviewedAt),
    sql`${recordings.recognition} is ${clip.rawRecognition}`,
  );
}

export function beforeGuess(cursor: { time: number; id: string }) {
  return sql`(${recordings.startedAt}, ${recordings.id}) < (${cursor.time}, ${cursor.id})`;
}
