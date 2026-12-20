import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { and, eq } from "drizzle-orm";
import { apiError, household, HttpError } from "@/lib/access";
import { db } from "@/lib/db";
import { reviewTarget } from "@/lib/still-review";
import { reviewImage } from "@/lib/review-image";
import { recordings } from "@/lib/schema";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { householdId } = await household(request.headers);
    const { id } = await params;
    const [recording] = await db
      .select()
      .from(recordings)
      .where(
        and(eq(recordings.id, id), eq(recordings.householdId, householdId)),
      );
    if (!recording || !/^[a-zA-Z0-9_-]+\.mp4$/.test(recording.filename))
      throw new HttpError(404, "Recording not found.");
    const paramsIn = new URL(request.url).searchParams;
    const mode = paramsIn.get("review");
    const key = paramsIn.get("target");
    const target = reviewTarget(recording.recognition);
    if (
      key !== null &&
      (!target || target.key !== key || (mode !== "animal" && mode !== "scene"))
    )
      throw new HttpError(409, "This review has changed.");
    const best =
      key !== null
        ? target?.preview
        : recording.recognition?.matches.length === 1 &&
            !recording.identityReviewedAt &&
            recording.recognition.maxVisibleAnimals === 1
          ? recording.recognition.matches[0].preview
          : undefined;
    const focused =
      best && (mode === "animal" || mode === "scene")
        ? await reviewImage(
            resolve(
              /* turbopackIgnore: true */ process.env.RECORDINGS_DIR ??
                "./data/recordings",
              recording.filename,
            ),
            recording.durationSeconds,
            best,
            mode === "animal",
            key !== null &&
              (mode === "scene" ||
                (recording.recognition?.maxVisibleAnimals ?? 0) > 1),
          ).catch(() => undefined)
        : undefined;
    if (key !== null && !focused)
      throw new HttpError(404, "This still is unavailable.");
    const data =
      focused ??
      (await readFile(
        /* turbopackIgnore: true */ resolve(
          process.env.RECORDINGS_DIR ?? "./data/recordings",
          recording.filename.replace(/\.mp4$/, ".jpg"),
        ),
      ).catch(() => null));
    if (!data) throw new HttpError(404, "Thumbnail is not ready.");
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return apiError(error);
  }
}
