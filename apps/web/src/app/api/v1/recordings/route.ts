import { and, desc, eq, isNull, isNotNull, or, sql } from "drizzle-orm";
import { apiError, household } from "@/lib/access";
import { db } from "@/lib/db";
import { recordings } from "@/lib/schema";
export async function GET(request: Request) {
  try {
    const { householdId } = await household(request.headers);
    const query = new URL(request.url).searchParams;
    const deviceId = query.get("deviceId");
    const petId = query.get("petId");
    return Response.json({
      recordings: await db
        .select()
        .from(recordings)
        .where(
          and(
            eq(recordings.householdId, householdId),
            deviceId ? eq(recordings.deviceId, deviceId) : undefined,
            petId === "unidentified"
              ? and(eq(recordings.animalReview,"unidentified"),isNull(recordings.petId), sql`json_array_length(${recordings.petIds}) = 0`,or(isNotNull(recordings.identityReviewedAt),sql`coalesce(json_array_length(json_extract(${recordings.recognition}, '$.matches')), 0) = 0`))
              : petId === "no-animals" ? eq(recordings.animalReview,"none") : petId
                ? or(eq(recordings.petId, petId), sql`exists (select 1 from json_each(${recordings.petIds}) where value = ${petId})`, and(isNull(recordings.identityReviewedAt),isNull(recordings.petId),sql`json_array_length(${recordings.petIds}) = 0`,sql`exists (select 1 from json_each(json_extract(${recordings.recognition}, '$.matches')) where json_extract(value, '$.petId') = ${petId})`))
                : undefined,
          ),
        )
        .orderBy(desc(recordings.startedAt))
        .limit(100),
    });
  } catch (e) {
    return apiError(e);
  }
}
