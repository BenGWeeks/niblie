import { and, eq, gte, isNull, sql } from "drizzle-orm";
import { recordings as r } from "./schema";
import type { db } from "./db";

// Reserve the first verified single-animal sighting in each UTC six-hour
// block. Rank before checking labels so answering doesn't refill the slot.
export async function discoveries(
  reader: typeof db,
  household: string,
  now = Date.now(),
) {
  const rec = r.recognition;
  const block = 6 * 3600000;
  const since = new Date((Math.floor(now / block) - 27) * block);
  const ranked = reader
    .select({
      id: r.id,
      reviewed: r.identityReviewedAt,
      pet: r.petId,
      pets: r.petIds,
      decision: r.animalReview,
      rank: sql<number>`row_number() over (partition by ${r.deviceId}, cast(${r.startedAt} / ${block} as integer) order by ${r.startedAt}, ${r.id})`.as(
        "ordinal",
      ),
    })
    .from(r)
    .where(
      and(
        eq(r.householdId, household),
        gte(r.startedAt, since),
        sql`${r.startedAt} <= ${now}
    and json_extract(${rec},'$.status')='uncertain'
    and json_extract(${rec},'$.presenceVerified')=1
    and json_extract(${rec},'$.maxVisibleAnimals')=1
    and json_array_length(${rec},'$.matches')=0
    and coalesce(json_array_length(${rec},'$.stillLabels'),0)=0
    and coalesce(json_array_length(${rec},'$.excludedPetIds'),0)=0
    and coalesce(json_extract(${rec},'$.retryRequested'),0)=0
    and json_extract(${rec},'$.retryPreview') is null
    and json_extract(${rec},'$.trainingState') is null`,
      ),
    )
    .as("candidates");
  const rows = await reader
    .select({ id: ranked.id })
    .from(ranked)
    .where(
      and(
        eq(ranked.rank, 1),
        isNull(ranked.reviewed),
        isNull(ranked.pet),
        eq(ranked.decision, "unidentified"),
        sql`json_array_length(${ranked.pets})=0`,
      ),
    );
  return new Set(rows.map((row) => row.id));
}
export function discoveryScope(ids: Set<string>) {
  return sql`${r.id} in (select value from json_each(${JSON.stringify([...ids])}))`;
}
