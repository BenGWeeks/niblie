import { eq, lte, or } from "drizzle-orm";
import type { db } from "./db";
import { trainingLease } from "./schema";
export async function reserve(
  writer: typeof db,
  recordingId: string,
  memberId: string,
  now: number,
) {
  const expiresAt = now + 90000;
  const rows = await writer
    .insert(trainingLease)
    .values({ recordingId, memberId, expiresAt })
    .onConflictDoUpdate({
      target: trainingLease.recordingId,
      set: { memberId, expiresAt },
      setWhere: or(
        lte(trainingLease.expiresAt, now),
        eq(trainingLease.memberId, memberId),
      ),
    })
    .returning({ id: trainingLease.recordingId });
  return rows.length === 1;
}
