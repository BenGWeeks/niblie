import { visitFilter } from "@/lib/review-visits";
import { discoveries, discoveryScope } from "@/lib/discovery";
import { sql, or, and, eq, count } from "drizzle-orm";
import { apiError, household, requireEditor, sameOrigin } from "@/lib/access";
import { db } from "@/lib/db";
import { recordings } from "@/lib/schema";
import { pendingGuess } from "@/lib/training-review";
import { reserve } from "@/lib/reserve";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    sameOrigin(request);
    const ctx = await household(request.headers);
    requireEditor(ctx.role);
    const { id } = await params;
    const scope = and(
      eq(recordings.householdId, ctx.householdId),
      or(pendingGuess, discoveryScope(await discoveries(db, ctx.householdId))),
      sql`json_extract(${recordings.recognition}, '$.trainingState') is null`,
    );
    const [clip] = await db
      .select({ id: recordings.id })
      .from(recordings)
      .where(and(scope, eq(recordings.id, id)));
    const claimed = !!clip && (await reserve(db, id, ctx.memberId, Date.now()));
    const [{ waiting }] = await db
      .select({ waiting: count() })
      .from(recordings)
      .where(and(scope, await visitFilter(db, ctx.householdId, true)));
    return Response.json({ claimed, waiting });
  } catch (e) {
    return apiError(e);
  }
}
