import { lstat, readdir, unlink } from "node:fs/promises";
import { resolve } from "node:path";
import { asc, eq, inArray, sql } from "drizzle-orm";
import { pendingCaptureMarker } from "../../../../services/bridge/capture-files";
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

function mediaFiles(dir: string, filename: string) {
  return [
    resolve(dir, filename),
    resolve(dir, filename.replace(/\.mp4$/, ".jpg")),
  ];
}

async function registeredFiles(db: typeof database, filenames: string[]) {
  const rows = await db
    .select({ filename: recordings.filename })
    .from(recordings)
    .where(inArray(recordings.filename, filenames));
  return new Set(rows.map((row) => row.filename));
}

async function inspectFile(path: string) {
  try {
    return await lstat(/* turbopackIgnore: true */ path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

// A process can stop while recording, or after the server accepts a clip but
// before the acknowledgement arrives. A registered file always wins.
export async function expireInterruptedCaptures(
  db: typeof database,
  dir: string,
  now = Date.now(),
) {
  const names = await readdir(/* turbopackIgnore: true */ dir).catch(
    (error) => {
      if (error.code === "ENOENT") return [];
      throw error;
    },
  );
  const pending = [];
  for (const name of names) {
    const match = pendingCaptureMarker.exec(name);
    if (!match) continue;
    const marker = resolve(dir, name);
    const info = await inspectFile(marker);
    if (!info?.isFile() || info.size !== 0 || info.mtimeMs > now - day)
      continue;
    pending.push({ marker, filename: match[1] + ".mp4" });
  }
  for (let i = 0; i < pending.length; i += batch) {
    const jobs = pending.slice(i, i + batch);
    const live = await registeredFiles(
      db,
      jobs.map((job) => job.filename),
    );
    for (const { marker, filename } of jobs) {
      try {
        if (!live.has(filename)) {
          const paths = mediaFiles(dir, filename);
          const files = await Promise.all(paths.map(inspectFile));
          if (
            files.some(
              (file) => file && (!file.isFile() || file.mtimeMs > now - day),
            )
          )
            continue;
          for (const path of paths) await remove(path);
        }
        await remove(marker);
      } catch {
        console.error("Interrupted camera capture cleanup failed. Will retry.");
      }
    }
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
      and (${recordingSettings.protectedBefore} is null or ${recordings.startedAt} >= ${recordingSettings.protectedBefore})
      and (${recordings.startedAt} <= ${now} - coalesce(${recordingSettings.retentionDays}, ${defaultRetentionDays}) * ${day}
 or (${recordings.routineRule} is not null and ${recordings.routineMatch}=1
 and ${recordings.startedAt} <= ${now - 2 * day}
 and ${recordings.source}='animal-camera' and ${recordings.reviewed}=0 and ${recordings.identityReviewedAt} is null
 and ${recordings.petId} is null and json_array_length(${recordings.petIds})=0 and ${recordings.animalReview}='unidentified'
 and ${recordings.estimatedGrams} is null and not exists (select 1 from json_each(${recordings.frameLabels}) where json_extract(value,'$.source')='human')))`,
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
  const liveFiles = await registeredFiles(
    db,
    jobs.map((job) => job.filename),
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
        for (const path of mediaFiles(dir, job.filename)) await remove(path);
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
      await expireInterruptedCaptures(db, dir);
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
