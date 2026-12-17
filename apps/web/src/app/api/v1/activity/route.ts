import { and, eq, gte, sql } from "drizzle-orm";
import { apiError, household, HttpError } from "@/lib/access";
import { db } from "@/lib/db";
import { recordings } from "@/lib/schema";

export async function GET(request: Request) {
  try {
    const { householdId } = await household(request.headers);
    const days = Number(new URL(request.url).searchParams.get("days") ?? 7);
    if (![7, 14, 30].includes(days))
      throw new HttpError(400, "Choose 7, 14 or 30 days.");
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const start = new Date(today.getTime() - (days - 1) * 86400000);
    const day = sql<string>`strftime('%Y-%m-%d', ${recordings.startedAt} / 1000, 'unixepoch')`;
    const rows = await db
      .select({
        day,
        clips: sql<number>`count(*)`,
        seconds: sql<number>`sum(${recordings.durationSeconds})`,
      })
      .from(recordings)
      .where(
        and(
          eq(recordings.householdId, householdId),
          gte(recordings.startedAt, start),
        ),
      )
      .groupBy(day);
    const points = Array.from({ length: days }, (_, index) => {
      const date = new Date(start.getTime() + index * 86400000)
        .toISOString()
        .slice(0, 10);
      const row = rows.find((r) => r.day === date);
      return {
        date,
        clips: Number(row?.clips ?? 0),
        seconds: Number(row?.seconds ?? 0),
      };
    });
    return Response.json(
      { points, timezone: "UTC" },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return apiError(error);
  }
}
