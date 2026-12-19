import {
  and,
  eq,
  desc,
  gte,
  lte,
  or,
  sql,
  isNotNull,
  isNull,
} from "drizzle-orm";
import { z } from "zod";
import { petAccess } from "@/lib/pet-access";
import { apiError, HttpError } from "@/lib/access";
import { calendarDay } from "@/lib/calendar-day";
import { db } from "@/lib/db";
import {
  petWeights,
  petNotes,
  recordings,
  devices,
  deviceFoods,
  foods,
} from "@/lib/schema";
import {
  activitySummary,
  weightSummary,
  summaryHighlights,
  selectedObservation,
} from "@/lib/pet-summary";
import { localSummary } from "@/lib/local-summary";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { pet, ctx } = await petAccess(request, (await params).id);
    const zone =
      new URL(request.url).searchParams.get("timeZone") ?? "Europe/London";
    const now = new Date();
    let day: string;
    try {
      day = calendarDay(now, zone);
    } catch {
      throw new HttpError(400, "Invalid time zone.");
    }
    const from = new Date(Date.parse(day + "T00:00:00Z") - 7 * 86400000);
    const firstDay = new Date(from.getTime() + 86400000)
      .toISOString()
      .slice(0, 10);
    const [weights, notes, clips, labels] = await Promise.all([
      db
        .select({
          grams: petWeights.grams,
          measuredAt: petWeights.measuredAt,
          datePrecision: petWeights.datePrecision,
        })
        .from(petWeights)
        .where(
          and(
            eq(petWeights.householdId, ctx.householdId),
            eq(petWeights.petId, pet.id),
            lte(petWeights.measuredAt, now),
          ),
        )
        .orderBy(desc(petWeights.measuredAt), desc(petWeights.createdAt))
        .limit(2),
      db
        .select({ date: petNotes.occurredOn, note: petNotes.body })
        .from(petNotes)
        .where(
          and(
            eq(petNotes.householdId, ctx.householdId),
            eq(petNotes.petId, pet.id),
            lte(petNotes.occurredOn, day),
          ),
        )
        .orderBy(desc(petNotes.occurredOn), desc(petNotes.createdAt))
        .limit(3),
      db
        .select({
          deviceId: recordings.deviceId,
          at: recordings.startedAt,
          camera: devices.name,
        })
        .from(recordings)
        .innerJoin(
          devices,
          and(
            eq(devices.id, recordings.deviceId),
            eq(devices.householdId, ctx.householdId),
          ),
        )
        .where(
          and(
            eq(recordings.householdId, ctx.householdId),
            gte(recordings.startedAt, from),
            lte(recordings.startedAt, now),
            isNotNull(recordings.identityReviewedAt),
            eq(recordings.animalReview, "animals"),
            or(
              eq(recordings.petId, pet.id),
              sql`exists (select 1 from json_each(${recordings.petIds}) where value = ${pet.id})`,
            ),
          ),
        )
        .orderBy(desc(recordings.startedAt)),
      db
        .select({
          deviceId: deviceFoods.deviceId,
          start: deviceFoods.startsAt,
          end: deviceFoods.endsAt,
          name: foods.name,
          nutrition: foods.nutrition,
        })
        .from(deviceFoods)
        .innerJoin(foods, eq(foods.id, deviceFoods.foodId))
        .where(
          and(
            eq(foods.householdId, ctx.householdId),
            eq(deviceFoods.householdId, ctx.householdId),
            lte(deviceFoods.startsAt, now),
            or(isNull(deviceFoods.endsAt), gte(deviceFoods.endsAt, from)),
          ),
        ),
    ]);
    const recent = clips.filter((c) => calendarDay(c.at, zone) >= firstDay);
    const context = labels
      .filter((l) =>
        recent.some(
          (c) =>
            c.deviceId === l.deviceId &&
            c.at >= l.start &&
            (!l.end || c.at < l.end),
        ),
      )
      .map(
        (l) =>
          l.name +
          (l.nutrition.energyKcalPer100g
            ? ` (${l.nutrition.energyKcalPer100g} kcal per 100 g)`
            : ""),
      );
    const nutrition =
      (context.length
        ? "Food at feeders visited over the last seven days included " +
          [...new Set(context)].join(", ") +
          ". "
        : "") + "Individual intake hasn’t been measured.";

    const summary = activitySummary(recent, day, zone);
    const health = weightSummary(weights, zone);
    const observations = summaryHighlights(
      notes,
      recent[0],
      weights[0],
      pet.targetWeightGrams,
      day,
      zone,
    );
    const highlight = z
      .number()
      .int()
      .min(-1)
      .max(observations.length - 1);
    const result = observations.length
      ? await localSummary(
          ctx.householdId + ":" + pet.id,
          "Prepare two separate extractive summaries for a pet profile. For activity choose the index of the most informative behaviour or activity observation from today only. For health select the most recent relevant health, appetite or nutrition observation from any day. Prefer useful note observations to calculated highlights. Use category-labelled highlights only in that category. Exclude note diagnoses, advice, prescriptions, recommendations, weight measurements, and incomplete sentences. Choose different observations. Return -1 for a section if no suitable observation exists.",
          {
            day,
            summary,
            health,
            observations: observations.map((o, index) => ({ index, ...o })),
          },
          z.object({ activity: highlight, health: highlight }),
        ).catch(() => null)
      : null;
    const activityHighlight = selectedObservation(
      observations,
      result?.activity,
      "activity",
      day,
    );
    const healthHighlight = selectedObservation(
      observations,
      result?.health,
      "health",
      day,
    );
    return Response.json(
      {
        day,
        summary,
        health,
        nutrition,
        activityHighlight,
        healthHighlight:
          healthHighlight === activityHighlight ? null : healthHighlight,
        ai: !!(activityHighlight || healthHighlight),
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    return apiError(e);
  }
}
