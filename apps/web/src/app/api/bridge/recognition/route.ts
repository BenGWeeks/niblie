import { classifyReview } from "@/lib/adaptive-review";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  and,
  desc,
  eq,
  isNotNull,
  isNull,
  inArray,
  or,
  sql,
} from "drizzle-orm";
import { z } from "zod";
import sharp from "sharp";
import { apiError, HttpError } from "@/lib/access";
import { requireBridge } from "@/lib/bridge-access";
import { db } from "@/lib/db";
import { routineMatch } from "@/lib/routine-moments";
import { goatIds } from "@/lib/animal-species";
import type { ReviewPreview } from "@/lib/types";
import { targetKey } from "@/lib/still-review";
import { devices, pets, petPhotos, recordings } from "@/lib/schema";
// Nope and partial dismissals are human decisions scoped to a specific
// reference set. Recheck them atomically when saving, even for a manual retry.
function notDismissed(revision: string | null) {
  return sql`(coalesce(json_extract(${recordings.recognition}, '$.reason'), '') not in ('Guess dismissed by a reviewer.', 'Remaining guesses await review.')
    or (${revision} is not null and coalesce(json_extract(${recordings.recognition}, '$.referenceVersion'), '') <> ${revision}))`;
}

export async function GET(request: Request) {
  try {
    requireBridge(request);
    const query = new URL(request.url).searchParams,
      deviceId = z.uuid().parse(query.get("deviceId"));
    const [device] = await db
      .select()
      .from(devices)
      .where(eq(devices.id, deviceId));
    if (!device?.enabled) throw new HttpError(404, "Device not found.");
    const animals = await db
      .select({
        id: pets.id,
        species: pets.species,
        breed: pets.breed,
        identifyingFeatures: pets.identifyingFeatures,
      })
      .from(pets)
      .where(eq(pets.householdId, device.householdId));
    const photos = await db
      .select()
      .from(petPhotos)
      .where(
        and(
          eq(petPhotos.householdId, device.householdId),
          eq(petPhotos.approved, true),
        ),
      )
      .orderBy(desc(petPhotos.createdAt));
    const clips = await db
      .select()
      .from(recordings)
      .where(
        and(
          eq(recordings.householdId, device.householdId),
          isNotNull(recordings.identityReviewedAt),
          eq(recordings.animalReview, "animals"),
        ),
      )
      .orderBy(desc(recordings.startedAt));
    const entries: {
      id: string;
      petId: string;
      species: string;
      source: "gallery" | "confirmed-moment" | "confirmed-still";
      preview?: ReviewPreview;
      version: string;
      filename?: string;
      durationSeconds?: number;
    }[] = [];
    for (const animal of animals) {
      for (const photo of photos
        .filter((p) => p.petId === animal.id)
        .slice(0, 60))
        entries.push({
          id: photo.id,
          petId: animal.id,
          species: animal.species,
          source: "gallery",
          version: photo.filename,
        });
      for (const clip of clips
        .filter((c) => {
          const ids = c.petIds.length ? c.petIds : c.petId ? [c.petId] : [];
          if (c.recognition?.stillLabels)
            return (
              ids.includes(animal.id) &&
              c.recognition.stillLabels.some((l) => l.petId === animal.id)
            );
          return ids.length === 1 && ids[0] === animal.id;
        })
        .slice(0, 12)) {
        const preview = clip.recognition?.stillLabels?.find(
          (l) => l.petId === animal.id,
        )?.preview;
        entries.push({
          id: clip.id,
          petId: animal.id,
          species: animal.species,
          source: preview ? "confirmed-still" : "confirmed-moment",
          ...(preview ? { preview } : {}),
          version: clip.identityReviewedAt!.toISOString(),
          filename: clip.filename,
          durationSeconds: clip.durationSeconds,
        });
      }
    }
    const revision = query.get("revision"),
      requestedRecording = query.get("recordingId");
    if (revision)
      z.string()
        .regex(/^[a-f0-9]{64}$/)
        .parse(revision);
    if (requestedRecording) z.uuid().parse(requestedRecording);
    const pipeline = query.get("pipeline");
    if (pipeline)
      z.string()
        .regex(/^[a-f0-9]{64}$/)
        .parse(pipeline);
    const referenceId = query.get("referenceId");
    if (referenceId) {
      z.uuid().parse(referenceId);
      const entry = entries.find((e) => e.id === referenceId);
      if (!entry) throw new HttpError(404, "Approved reference not found.");
      // A general thumbnail may depict a different pet. The private
      // recognition worker samples reviewed stills at their saved time.
      if (entry.source === "confirmed-still")
        throw new HttpError(404, "Use the reviewed still.");
      const filename =
        entry.source === "gallery"
          ? photos.find((p) => p.id === entry.id)!.filename
          : clips
              .find((c) => c.id === entry.id)!
              .filename.replace(/\.mp4$/, ".jpg");
      if (!/^[a-f0-9-]{36}\.(webp|jpg)$/.test(filename))
        throw new HttpError(404, "Reference unavailable.");
      const path = resolve(
        /* turbopackIgnore: true */ entry.source === "gallery"
          ? (process.env.PET_REFERENCE_DIR ?? "./data/pet-references")
          : (process.env.RECORDINGS_DIR ?? "./data/recordings"),
        filename,
      );
      const bytes = await readFile(/* turbopackIgnore: true */ path).catch(
        () => null,
      );
      if (!bytes) throw new HttpError(404, "Reference unavailable.");
      const preview = await sharp(bytes)
        .rotate()
        .resize(960, 960, { fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 90 })
        .toBuffer();
      return new Response(new Uint8Array(preview), {
        headers: { "Content-Type": "image/jpeg", "Cache-Control": "no-store" },
      });
    }
    // A legacy goat suggestion can have a review crop even though the
    // detector had no goat class. Recheck only unreviewed matches.
    const needsGoatCheck = inArray(
      sql`json_extract(candidate.value, '$.petId')`,
      goatIds(animals),
    );
    const retryUncertain =
      pipeline && revision
        ? and(
            sql`json_extract(${recordings.recognition}, '$.status') = 'uncertain'`,
            sql`json_extract(${recordings.recognition}, '$.maxVisibleAnimals') > 0`,
            sql`coalesce(json_extract(${recordings.recognition}, '$.presenceVerified'), 1) = 1`,
            sql`coalesce(json_extract(${recordings.recognition}, '$.pipelineVersion'), '') <> ${pipeline}`,
          )
        : undefined;
    // Prioritise entirely new sightings before applying the limit. A pipeline
    // upgrade alone should not requeue empty scenes or accepted suggestions.
    const pending =
      query.get("manifest") === "1"
        ? []
        : await db
            .select({
              id: recordings.id,
              filename: recordings.filename,
              durationSeconds: recordings.durationSeconds,
              source: recordings.source,
              recognition: recordings.recognition,
            })
            .from(recordings)
            .where(
              and(
                eq(recordings.deviceId, device.id),
                eq(recordings.householdId, device.householdId),
                inArray(recordings.source, ["animal-camera", "motion-camera"]),
                isNull(recordings.identityReviewedAt),
                isNull(recordings.petId),
                sql`json_array_length(${recordings.petIds}) = 0`,
                notDismissed(revision),
                requestedRecording
                  ? eq(recordings.id, requestedRecording)
                  : undefined,
                revision && !requestedRecording
                  ? or(
                      isNull(recordings.recognition),
                      sql`json_extract(${recordings.recognition}, '$.retryRequested') = 1`,
                      sql`coalesce(json_extract(${recordings.recognition}, '$.referenceVersion'), '') <> ${revision}`,
                      retryUncertain,
                      pipeline
                        ? and(
                            sql`json_extract(${recordings.recognition}, '$.status') = 'matched'`,
                            sql`coalesce(json_extract(${recordings.recognition}, '$.pipelineVersion'), '') <> ${pipeline}`,
                            sql`exists (select 1 from json_each(json_extract(${recordings.recognition}, '$.matches')) as candidate
                              where json_extract(candidate.value, '$.preview') is null or ${needsGoatCheck})`,
                          )
                        : undefined,
                    )
                  : undefined,
              ),
            )
            .orderBy(
              desc(
                sql`coalesce(json_extract(${recordings.recognition}, '$.retryRequested'),0)`,
              ),
              desc(isNull(recordings.recognition)),
              desc(recordings.startedAt),
            )
            .limit(1000);
    return Response.json(
      { animals, references: entries, pending },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return apiError(e);
  }
}

export async function PATCH(request: Request) {
  try {
    requireBridge(request);
    const data = z
      .object({
        deviceId: z.uuid(),
        recordingId: z.uuid(),
        recoveryId: z.uuid().optional(),
        recognition: z
          .object({
            model: z.literal("rtdetr-v2-r18+pet-reid-small-v1"),
            referenceVersion: z.string().regex(/^[a-f0-9]{64}$/),
            pipelineVersion: z
              .string()
              .regex(/^[a-f0-9]{64}$/)
              .optional(),
            status: z.enum(["matched", "uncertain"]),
            excludedPetIds: z.array(z.uuid()).max(1000).optional(),
            matches: z
              .array(
                z
                  .object({
                    petId: z.uuid(),
                    similarity: z.number().min(-1).max(1),
                    margin: z.number().min(0).max(2),
                    support: z.number().int().min(1).max(1000),
                    frames: z.number().int().min(2).max(12),
                    preview: z
                      .object({
                        frame: z.number().int().min(0).max(11),
                        phase: z.enum(["middle", "start"]),
                        box: z
                          .array(z.number().min(-960).max(10000))
                          .length(4)
                          .refine(
                            ([x, y, r, b]) =>
                              r > x && b > y && r > 0 && b > 0 && x < 960,
                          ),
                        detectionScore: z.number().min(0).max(1),
                      })
                      .strict()
                      .optional(),
                  })
                  .strict(),
              )
              .max(20),
            referenceCount: z.number().int().min(0).max(10000),
            maxVisibleAnimals: z.number().int().min(0).max(8),
            appearanceChecked: z.boolean().optional(),
            allDetectionsMatched: z.boolean().optional(),
            presenceVerified: z.boolean().optional(),
            appearanceModel: z.string().max(100).optional(),
            reason: z.string().max(300),
          })
          .strict(),
      })
      .strict()
      .parse(await request.json());
    if (data.recognition.matches.length && !data.recognition.appearanceChecked)
      throw new HttpError(400, "Identity appearance verification required.");
    if (
      (data.recognition.status === "matched") !==
      !!data.recognition.matches.length
    )
      throw new HttpError(400, "Invalid matching outcome.");
    const [device] = await db
      .select()
      .from(devices)
      .where(eq(devices.id, data.deviceId));
    if (!device?.enabled) throw new HttpError(404, "Device not found.");
    for (const match of data.recognition.matches) {
      const [pet] = await db
        .select({ id: pets.id })
        .from(pets)
        .where(
          and(
            eq(pets.id, match.petId),
            eq(pets.householdId, device.householdId),
          ),
        );
      if (!pet) throw new HttpError(404, "Animal not found.");
    }
    // A worker with a stale manifest cannot clear a human exclusion or create one.
    const excluded = data.recognition.excludedPetIds ?? [];
    if (data.recognition.matches.some((m) => excluded.includes(m.petId)))
      throw new HttpError(409, "A reviewer already ruled out this animal.");
    const [source] = await db
      .select({
        recognition: recordings.recognition,
        routineRule: recordings.routineRule,
      })
      .from(recordings)
      .where(
        and(
          eq(recordings.id, data.recordingId),
          eq(recordings.householdId, device.householdId),
          eq(recordings.deviceId, device.id),
        ),
      );
    if (data.recoveryId !== source?.recognition?.recoveryId)
      throw new HttpError(409, "Review changed.");
    const retryPreview = source?.recognition?.retryPreview;
    if (
      retryPreview &&
      (data.recognition.matches.length > 1 ||
        data.recognition.matches.some(
          (m) => !m.preview || targetKey(m.preview) !== targetKey(retryPreview),
        ))
    )
      throw new HttpError(
        409,
        "The proposed animal must be in the reviewed still.",
      );
    const scope = and(
      sql`coalesce(json_extract(${recordings.recognition}, '$.excludedPetIds'), '[]') = ${JSON.stringify(excluded)}`,
      notDismissed(data.recognition.referenceVersion),
      sql`json_extract(${recordings.recognition}, '$.recoveryId') is ${data.recoveryId ?? null}`,
      eq(recordings.id, data.recordingId),
      eq(recordings.deviceId, device.id),
      eq(recordings.householdId, device.householdId),
      isNull(recordings.identityReviewedAt),
      isNull(recordings.petId),
      sql`json_array_length(${recordings.petIds}) = 0`,
    );
    const changed = await db
      .update(recordings)
      .set({
        routineMatch:
          !retryPreview &&
          routineMatch(source?.routineRule ?? null, data.recognition),
        recognition: retryPreview
          ? {
              ...data.recognition,
              retryPreview,
              skippedPreviews: source?.recognition?.skippedPreviews,
            }
          : classifyReview(
              data.recordingId,
              data.recognition,
              source?.recognition?.skippedPreviews,
            ),
        ...(data.recognition.matches.length ||
        data.recognition.presenceVerified === true
          ? { source: "animal-camera" }
          : data.recognition.presenceVerified === false
            ? { source: "motion-camera" }
            : {}),
      })
      .where(scope)
      .returning({ id: recordings.id });
    if (!changed.length)
      throw new HttpError(
        409,
        "Moment unavailable or already reviewed; human correction preserved.",
      );
    return Response.json({ saved: true });
  } catch (e) {
    return apiError(e);
  }
}
