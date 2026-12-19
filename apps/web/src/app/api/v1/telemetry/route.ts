import { desc, eq } from "drizzle-orm";
import { apiError, household } from "@/lib/access";
import { db } from "@/lib/db";
import { readingLifetimeMs } from "@/lib/reading-time";
import { telemetry } from "@/lib/schema";
export async function GET(request: Request) {
  try {
    const { householdId } = await household(request.headers);
    const rows = await db
      .select()
      .from(telemetry)
      .where(eq(telemetry.householdId, householdId))
      .orderBy(desc(telemetry.capturedAt))
      .limit(1000);
    const seen = new Set<string>();
    return Response.json(
      {
        readings: rows
          .filter((row) => {
            if (seen.has(row.deviceId)) return false;
            seen.add(row.deviceId);
            return true;
          })
          .map((row) => ({
            ...row,
            stale: Date.now() - row.capturedAt.getTime() > readingLifetimeMs,
          })),
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return apiError(error);
  }
}
