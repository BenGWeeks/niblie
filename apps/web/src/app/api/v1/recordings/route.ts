import { visitFilter } from "@/lib/review-visits";
import { discoveries, discoveryScope } from "@/lib/discovery";
import {
  getTableColumns,
  gte,
  inArray,
  and,
  desc,
  eq,
  isNull,
  isNotNull,
  or,
  sql,
} from "drizzle-orm";
import { z } from "zod";
import {
  beforeGuess,
  firstGuess,
  pendingGuess,
  trainingPending,
} from "@/lib/training-review";
import { apiError, household } from "@/lib/access";
import { db } from "@/lib/db";
import { devices, recordings } from "@/lib/schema";
export async function GET(request: Request) {
  try {
    const { householdId } = await household(request.headers);
    const query = new URL(request.url).searchParams;
    const deviceId = query.get("deviceId");
    const petId = query.get("petId");
    const { filename, ...fields } = getTableColumns(recordings);
    void filename;
    // Keep the browse list and include every clip needed for a busy camera's 24-hour chart.
    const includeDay =
      deviceId &&
      query.get("includeDay") === "1" &&
      !petId &&
      !query.has("suggestions");
    const timeline = includeDay
      ? or(
          gte(recordings.startedAt, new Date(Date.now() - 86_400_000)),
          inArray(
            recordings.id,
            db
              .select({ id: recordings.id })
              .from(recordings)
              .where(
                and(
                  eq(recordings.householdId, householdId),
                  eq(recordings.deviceId, deviceId),
                ),
              )
              .orderBy(desc(recordings.startedAt))
              .limit(100),
          ),
        )
      : undefined;
    const suggestions = query.get("suggestions") === "1";
    const cursor =
      suggestions && query.has("beforeId")
        ? {
            id: z.string().min(1).max(128).parse(query.get("beforeId")),
            retry: query.get("beforeRetry") === "1",
            time: z.coerce
              .number()
              .int()
              .parse(query.get("beforeTime") ?? undefined),
          }
        : null;
    const visible = suggestions
      ? await visitFilter(db, householdId)
      : undefined;
    const unknown =
      suggestions && query.get("discovery") === "1"
        ? await discoveries(db, householdId)
        : new Set<string>();
    const rows = await db
      .select({
        ...fields,
        waiting: suggestions ? sql<number>`count(*) over ()` : sql<number>`0`,
      })
      .from(recordings)
      .where(
        and(
          eq(recordings.householdId, householdId),
          timeline,
          visible,
          deviceId ? eq(recordings.deviceId, deviceId) : undefined,
          suggestions
            ? or(trainingPending, discoveryScope(unknown))
            : undefined,
          cursor ? beforeGuess(cursor) : undefined,
          petId === "unidentified"
            ? and(
                eq(recordings.animalReview, "unidentified"),
                isNull(recordings.petId),
                sql`json_array_length(${recordings.petIds}) = 0`,
                or(
                  isNotNull(recordings.identityReviewedAt),
                  sql`coalesce(json_array_length(json_extract(${recordings.recognition}, '$.matches')), 0) = 0`,
                ),
              )
            : petId === "no-animals"
              ? eq(recordings.animalReview, "none")
              : petId
                ? or(
                    eq(recordings.petId, petId),
                    sql`exists (select 1 from json_each(${recordings.petIds}) where value = ${petId})`,
                    query.get("includeSuggested") === "1"
                      ? and(
                          pendingGuess,
                          sql`exists (select 1 from json_each(json_extract(${recordings.recognition}, '$.matches')) where json_extract(value, '$.petId') = ${petId})`,
                        )
                      : undefined,
                  )
                : undefined,
        ),
      )
      .orderBy(
        ...(suggestions ? [desc(firstGuess)] : []),
        desc(recordings.startedAt),
        desc(recordings.id),
      )
      .limit(includeDay ? -1 : 100);
    return Response.json(
      {
        recordings: rows.map(({ waiting, ...clip }) => {
          void waiting;
          return unknown.has(clip.id)
            ? { ...clip, identifyAnimal: true }
            : clip;
        }),
        ...(suggestions
          ? {
              waiting: rows[0]?.waiting ?? 0,
              devices: rows.length
                ? await db
                    .select({ id: devices.id, name: devices.name })
                    .from(devices)
                    .where(
                      and(
                        eq(devices.householdId, householdId),
                        inArray(devices.id, [
                          ...new Set(rows.map((row) => row.deviceId)),
                        ]),
                      ),
                    )
                : [],
            }
          : {}),
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    return apiError(e);
  }
}
