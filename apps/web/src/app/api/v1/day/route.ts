import { and, eq, gte, lt, desc, sql } from "drizzle-orm";
import { repeatedReviews } from "@/lib/review-visits";
import { discoveries } from "@/lib/discovery";
import { z } from "zod";
import { apiError, household, HttpError } from "@/lib/access";
import { db } from "@/lib/db";
import { devices, pets, recordings } from "@/lib/schema";
import { feedHistory } from "@/lib/feed-history";
import { calendarDay } from "@/lib/calendar-day";
export async function GET(request: Request) {
  try {
    const ctx = await household(request.headers),
      query = new URL(request.url).searchParams;
    const deviceId = z
      .string()
      .min(1)
      .max(128)
      .nullable()
      .parse(query.get("deviceId"));
    const day = z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .parse(query.get("date")),
      timeZone = z
        .string()
        .max(100)
        .parse(query.get("timeZone") ?? "Europe/London");
    const utc = Date.parse(day + "T00:00:00Z");
    if (
      !Number.isFinite(utc) ||
      new Date(utc).toISOString().slice(0, 10) !== day
    )
      throw new HttpError(400, "Choose a valid calendar day.");
    try {
      calendarDay(utc, timeZone);
    } catch {
      throw new HttpError(400, "Choose a valid timezone.");
    }
    // This broad UTC window covers every IANA offset, including DST changes.
    // Filtering by local calendar date avoids assuming all days have 24 hours.
    const rows = await db
      .select({
        id: recordings.id,
        deviceId: recordings.deviceId,
        petId: recordings.petId,
        petIds: recordings.petIds,
        source: recordings.source,
        routineRule: recordings.routineRule,
        routineMatch: recordings.routineMatch,
        protectedActivity:
          sql<boolean>`(${recordings.estimatedGrams} is not null or exists(select 1 from json_each(${recordings.frameLabels}) where json_extract(value,'$.source')='human'))`.mapWith(
            Boolean,
          ),
        cameraEvents: recordings.cameraEvents,
        recognition: recordings.recognition,
        animalReview: recordings.animalReview,
        identityReviewedAt: recordings.identityReviewedAt,
        startedAt: recordings.startedAt,
        durationSeconds: recordings.durationSeconds,
        reviewed: recordings.reviewed,
      })
      .from(recordings)
      .where(
        and(
          eq(recordings.householdId, ctx.householdId),
          deviceId ? eq(recordings.deviceId, deviceId) : undefined,
          gte(recordings.startedAt, new Date(utc - 86400000)),
          lt(recordings.startedAt, new Date(utc + 2 * 86400000)),
        ),
      )
      .orderBy(desc(recordings.startedAt));
    const feeds = (
      await feedHistory(
        ctx.householdId,
        new Date(utc - 86400000),
        new Date(utc + 2 * 86400000),
        deviceId ?? undefined,
      )
    ).filter((r) => calendarDay(r.requestedAt, timeZone) === day);
    const events = rows.filter(
      (r) => calendarDay(r.startedAt, timeZone) === day,
    );
    const grouped = repeatedReviews(events);
    const unknown = await discoveries(db, ctx.householdId);
    const animals = await db
      .select()
      .from(pets)
      .where(eq(pets.householdId, ctx.householdId));
    const cameras = await db
      .select({
        id: devices.id,
        name: devices.name,
        location: devices.location,
        kind: devices.kind,
        enabled: devices.enabled,
      })
      .from(devices)
      .where(
        and(
          eq(devices.householdId, ctx.householdId),
          deviceId ? eq(devices.id, deviceId) : undefined,
        ),
      );
    return Response.json(
      {
        date: day,
        timeZone,
        recordings: events.map((event) =>
          grouped.has(event.id)
            ? { ...event, groupedForTraining: true }
            : unknown.has(event.id)
              ? { ...event, identifyAnimal: true }
              : event,
        ),
        pets: animals,
        devices: cameras,
        feeds,
        canEdit: ctx.role
          .split(",")
          .some((r) => ["owner", "admin", "editor"].includes(r)),
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    return apiError(e);
  }
}
