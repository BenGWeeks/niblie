import { rm } from "node:fs/promises";
import { resolve } from "node:path";
import { asc, eq, or, sql } from "drizzle-orm";
import { db } from "./db";
import { foodPhotos, foodPhotoCleanup } from "./schema";
type CleanupState = { busy: boolean; timer?: ReturnType<typeof setInterval> };
const state = globalThis as typeof globalThis & {
  nibliePhotoCleanup?: CleanupState;
};
const cleanup: CleanupState =
  state.nibliePhotoCleanup ?? (state.nibliePhotoCleanup = { busy: false });
/** Deletion jobs are inserted by a DB trigger in the same transaction as metadata deletion. */
export async function drainPhotoCleanup() {
  if (cleanup.busy) return;
  cleanup.busy = true;
  try {
    const jobs = await db
      .select()
      .from(foodPhotoCleanup)
      .orderBy(
        asc(foodPhotoCleanup.lastAttemptAt),
        asc(foodPhotoCleanup.createdAt),
      )
      .limit(100);
    for (const job of jobs) {
      try {
        if (
          !/^[a-f0-9-]{36}(\.webp|\.original\.(jpg|png|webp|heic))$/.test(
            job.filename,
          )
        )
          throw Error("Invalid queued photo filename.");
        const [referenced] = await db
          .select({ id: foodPhotos.id })
          .from(foodPhotos)
          .where(
            or(
              eq(foodPhotos.filename, job.filename),
              eq(foodPhotos.originalFilename, job.filename),
            ),
          )
          .limit(1);
        // A restored/live record always takes precedence over a stale cleanup job.
        if (!referenced)
          await rm(
            resolve(
              /* turbopackIgnore: true */ process.env.FOOD_PHOTOS_DIR ??
                "./data/food-photos",
              job.filename,
            ),
            { force: true },
          );
        await db
          .delete(foodPhotoCleanup)
          .where(eq(foodPhotoCleanup.id, job.id));
      } catch {
        await db
          .update(foodPhotoCleanup)
          .set({
            attempts: sql`${foodPhotoCleanup.attempts}+1`,
            lastAttemptAt: new Date(),
          })
          .where(eq(foodPhotoCleanup.id, job.id));
      }
    }
  } finally {
    cleanup.busy = false;
  }
}
export function startPhotoCleanup() {
  if (cleanup.timer) return;
  const configured = Number(process.env.PHOTO_CLEANUP_INTERVAL_MS ?? 60000),
    interval =
      Number.isFinite(configured) && configured >= 1000 ? configured : 60000;
  const run = () => {
    void drainPhotoCleanup().catch(() =>
      console.error("Photo cleanup remains queued for retry."),
    );
  };
  run();
  cleanup.timer = setInterval(run, interval);
  cleanup.timer.unref();
}
