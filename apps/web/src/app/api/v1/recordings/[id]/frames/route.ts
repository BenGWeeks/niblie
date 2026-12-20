import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, readFile, rename, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { and, eq, inArray, desc } from "drizzle-orm";
import { z } from "zod";
import { apiError, household, HttpError } from "@/lib/access";
import { db } from "@/lib/db";
import { activityLabels } from "@/lib/frame-activity";
import { localSummary } from "@/lib/local-summary";
import sharp from "sharp";
import { recordings, pets, petPhotos } from "@/lib/schema";
const run = promisify(execFile),
  pending = new Map<string, Promise<void>>();
let active = 0;
const queue: Array<() => void> = [];
async function acquire() {
  if (active < 2) {
    active++;
    return;
  }
  await new Promise<void>((resolve) => queue.push(resolve));
}
function release() {
  const next = queue.shift();
  if (next) next();
  else active--;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await household(request.headers),
      id = z.uuid().parse((await params).id);
    const [clip] = await db
      .select()
      .from(recordings)
      .where(
        and(eq(recordings.id, id), eq(recordings.householdId, ctx.householdId)),
      );
    if (!clip || !/^[a-zA-Z0-9_-]+\.mp4$/.test(clip.filename))
      throw new HttpError(404, "Recording not found.");
    const times = Array.from(
      { length: 6 },
      (_, i) =>
        Math.round(((i * Math.max(0, clip.durationSeconds - 0.5)) / 5) * 100) /
        100,
    );
    const value = new URL(request.url).searchParams.get("index");
    if (value === null) {
      const frames = times.map((seconds, index) => {
        const label = clip.frameLabels.find(
          (f) => f.index === index && Math.abs(f.seconds - seconds) < 0.5,
        );
        return { index, seconds, label: label?.label, source: label?.source };
      });
      if (
        new URL(request.url).searchParams.get("analyse") === "1" &&
        frames.some((f) => !f.label)
      ) {
        const confirmed = clip.petIds.length
          ? clip.petIds
          : clip.petId
            ? [clip.petId]
            : [];
        const ids =
          clip.animalReview === "none"
            ? []
            : confirmed.length || clip.identityReviewedAt
              ? confirmed
              : (clip.recognition?.matches.map((m) => m.petId) ?? []);
        const candidates = ids.length
          ? await db
              .select({ id: pets.id, name: pets.name })
              .from(pets)
              .where(
                and(
                  eq(pets.householdId, ctx.householdId),
                  inArray(pets.id, ids),
                ),
              )
              .limit(6)
          : [];
        const images = await Promise.all(
          frames.map(async (f) =>
            (
              await readFile(
                /* turbopackIgnore: true */ resolve(
                  process.env.RECORDINGS_DIR ?? "./data/recordings",
                  "frames",
                  clip.id + "-" + f.index + ".jpg",
                ),
              )
            ).toString("base64"),
          ),
        );
        const names: string[] = [];
        for (const pet of candidates) {
          const [photo] = await db
            .select({ filename: petPhotos.filename })
            .from(petPhotos)
            .where(
              and(
                eq(petPhotos.petId, pet.id),
                eq(petPhotos.householdId, ctx.householdId),
                eq(petPhotos.approved, true),
              ),
            )
            .orderBy(desc(petPhotos.createdAt))
            .limit(1);
          if (!photo || !/^[a-f0-9-]{36}\.webp$/.test(photo.filename)) continue;
          const bytes = await readFile(
            /* turbopackIgnore: true */ resolve(
              process.env.PET_REFERENCE_DIR ?? "./data/pet-references",
              photo.filename,
            ),
          ).catch(() => null);
          if (!bytes) continue;
          images.push(
            (
              await sharp(bytes)
                .resize(400, 400, { fit: "inside" })
                .jpeg()
                .toBuffer()
            ).toString("base64"),
          );
          names.push(pet.name);
        }
        const schema = z.object({
          frames: z
            .array(
              z.object({
                pets: z.array(z.number().int().min(0).max(5)),
                other: z.boolean(),
                unclear: z.boolean(),
              }),
            )
            .length(6),
        });
        const result = await localSummary(
          ctx.householdId + clip.id,
          "The FIRST SIX images are chronological camera stills. The remaining images are numbered reference portraits, starting at zero. Return exactly six observations in order, one per camera still. For each, list only the indices of clearly matching visible pets in pets, using coat markings and colour. Empty scene means empty list. Set other for an unmatched animal. Set unclear when visibility or identity is uncertain. Never assume the same pets remain across frames.",
          { referenceCount: names.length, indices: names.map((_, i) => i) },
          schema,
          images,
        ).catch(() => null);
        if (!result) throw new HttpError(503, "AI frame labels unavailable.");
        const labels = activityLabels(result.frames, names);
        for (const frame of frames)
          if (!frame.label) {
            frame.label = labels[frame.index];
            frame.source = "ai";
          }
      }
      return Response.json(
        { frames },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    }
    const index = z.coerce.number().int().min(0).max(5).parse(value),
      root = resolve(
        /* turbopackIgnore: true */ process.env.RECORDINGS_DIR ??
          "./data/recordings",
      ),
      folder = resolve(root, "frames"),
      filename = resolve(folder, `${clip.id}-${index}.jpg`);
    let bytes = await readFile(/* turbopackIgnore: true */ filename).catch(
      () => null,
    );
    if (!bytes) {
      if (!pending.has(filename)) {
        if (pending.size >= 18)
          throw new HttpError(503, "Keyframes are busy. Try again shortly.");
        const job = (async () => {
          await acquire();
          try {
            await mkdir(folder, { recursive: true });
            const temporary = resolve(folder, `${crypto.randomUUID()}.jpg`);
            try {
              await run(
                "ffmpeg",
                [
                  "-hide_banner",
                  "-loglevel",
                  "error",
                  "-nostdin",
                  "-ss",
                  String(times[index]),
                  "-i",
                  resolve(root, clip.filename),
                  "-frames:v",
                  "1",
                  "-vf",
                  "scale=480:-2",
                  "-q:v",
                  "4",
                  "-y",
                  temporary,
                ],
                { timeout: 15000, maxBuffer: 8192 },
              );
              await rename(temporary, filename);
              // A retention sweep may have finished during frame extraction.
              const [stillSaved] = await db
                .select({ id: recordings.id })
                .from(recordings)
                .where(
                  and(
                    eq(recordings.id, clip.id),
                    eq(recordings.householdId, ctx.householdId),
                  ),
                );
              if (!stillSaved) {
                await rm(filename, { force: true });
                throw new HttpError(404, "Recording expired.");
              }
            } finally {
              await rm(temporary, { force: true });
            }
          } finally {
            release();
          }
        })().finally(() => pending.delete(filename));
        pending.set(filename, job);
      }
      await pending.get(filename);
      bytes = await readFile(/* turbopackIgnore: true */ filename);
    }
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    return apiError(e);
  }
}
