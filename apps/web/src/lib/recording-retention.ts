import { unlink } from "node:fs/promises";
import { resolve } from "node:path";
import { asc, eq, inArray, sql } from "drizzle-orm";
import type { db as database } from "./db";
import { recordingCleanup, recordings, recordingSettings } from "./schema";
import { defaultRetentionDays, maxRetentionDays } from "./recording-settings";

const day = 86_400_000;
const batch = 100;
const state = globalThis as typeof globalThis & {
  retentionTimer?: NodeJS.Timeout;
  retentionRunning?: boolean;
};

async function remove(path: string) {
  try {
    await unlink(/* turbopackIgnore: true */ path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

// The delete trigger journals file work in the same transaction as expiry.
// A crash or a temporarily unwritable recording volume leaves the job retryable.
export async function expireRecordings(
  db: typeof database,
  dir: string,
  now = Date.now(),
) {
  const expired = db
    .select({ id: recordings.id })
    .from(recordings)
    .leftJoin(
      recordingSettings,
      eq(recordingSettings.householdId, recordings.householdId),
    )
    .where(
      sql`coalesce(${recordingSettings.retentionDays}, ${defaultRetentionDays}) between 1 and ${maxRetentionDays}
      and ${recordings.startedAt} <= ${now} - coalesce(${recordingSettings.retentionDays}, ${defaultRetentionDays}) * ${day}`,
    )
    .orderBy(asc(recordings.startedAt))
    .limit(batch);
  const removed = await db
    .delete(recordings)
    .where(inArray(recordings.id, expired))
    .returning({ id: recordings.id });
  const jobs = await db
    .select()
    .from(recordingCleanup)
    .orderBy(asc(recordingCleanup.queuedAt))
    .limit(batch);
  if (!jobs.length) return removed.length === batch;
  const liveFiles = new Set(
    (
      await db
        .select({ filename: recordings.filename })
        .from(recordings)
        .where(
          inArray(
            recordings.filename,
            jobs.map((job) => job.filename),
          ),
        )
    ).map((row) => row.filename),
  );
  const cleaned: string[] = [];
  const failed: string[] = [];
  for (const job of jobs) {
    try {
      if (
        !/^[a-zA-Z0-9_-]+\.mp4$/.test(job.filename) ||
        !/^[a-zA-Z0-9_-]+$/.test(job.id)
      )
        throw Error("Invalid recording path");
      if (!liveFiles.has(job.filename)) {
        await remove(resolve(dir, job.filename));
        await remove(resolve(dir, job.filename.replace(/\.mp4$/, ".jpg")));
      }
      await Promise.all(
        Array.from({ length: 6 }, (_, i) =>
          remove(resolve(dir, "frames", job.id + "-" + i + ".jpg")),
        ),
      );
      cleaned.push(job.id);
    } catch {
      failed.push(job.id);
    }
  }
  // Complete a whole batch with one write so cleanup does not lock out new recordings.
  if (cleaned.length)
    await db
      .delete(recordingCleanup)
      .where(inArray(recordingCleanup.id, cleaned));
  if (failed.length) {
    await db
      .update(recordingCleanup)
      .set({ queuedAt: new Date() })
      .where(inArray(recordingCleanup.id, failed));
    console.error("Camera media cleanup failed. Will retry.");
  }
  return removed.length === batch || cleaned.length === batch;
}

export function startRecordingRetention() {
  if (
    state.retentionTimer ||
    process.env.NEXT_PHASE === "phase-production-build"
  )
    return;
  const dir = resolve(
    /* turbopackIgnore: true */ process.env.RECORDINGS_DIR ??
      "./data/recordings",
  );
  async function run() {
    if (state.retentionRunning) return;
    state.retentionRunning = true;
    try {
      const { db } = await import("./db");
      // Bound work per tick even when clearing a large backlog.
      for (let i = 0; i < 10; i++)
        if (!(await expireRecordings(db, dir))) break;
    } catch {
      console.error(
        "Camera retention check failed. Check database migrations and storage.",
      );
    } finally {
      state.retentionRunning = false;
    }
  }
  state.retentionTimer = setInterval(run, 15 * 60_000);
  state.retentionTimer.unref();
  void run();
}
