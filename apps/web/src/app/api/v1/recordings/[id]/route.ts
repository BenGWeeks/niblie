import { publicAppURL } from "@/lib/app-url";
import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import {
  apiError,
  household,
  HttpError,
  requireEditor,
  sameOrigin,
} from "@/lib/access";
import { db } from "@/lib/db";
import { pets, recordings } from "@/lib/schema";
import { confirmedAnimalIds } from "@/lib/types";
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    sameOrigin(request);
    const ctx = await household(request.headers);
    requireEditor(ctx.role);
    const [clip] = await db
      .select()
      .from(recordings)
      .where(
        and(
          eq(recordings.id, (await params).id),
          eq(recordings.householdId, ctx.householdId),
        ),
      );
    if (!clip) throw new HttpError(404, "Recording not found.");
    const expectedGuess = z
      .object({
        version: z.string().nullable(),
        petIds: z.array(z.uuid()).min(1).max(20),
      })
      .strict();
    const input = z
      .union([
        z.object({ rejectSuggestion: z.literal(true), expectedGuess }).strict(),
        z
          .object({
            noAnimals: z.literal(true),
            expectedGuess: expectedGuess.optional(),
          })
          .strict(),
        z
          .object({
            petIds: z.array(z.uuid()).max(20),
            expectedGuess: expectedGuess.optional(),
          })
          .strict(),
        z.object({
          removePetId: z.uuid(),
          expectedGuess: expectedGuess.optional(),
        }).strict(),
        z.object({ petId: z.uuid().nullable() }).strict(),
      ])
      .parse(await request.json());
    const expected = "expectedGuess" in input ? input.expectedGuess : undefined;
    const current = clip.recognition;
    const conflict = new HttpError(
      409,
      "The labels on this moment have changed. Reopen it to see the latest review.",
    );
    if (
      expected &&
      (!current ||
        current.status !== "matched" ||
        clip.animalReview === "none" ||
        (current.referenceVersion ?? null) !== expected.version ||
        JSON.stringify(current.matches.map((m) => m.petId)) !==
          JSON.stringify(expected.petIds))
    )
      throw conflict;
    const confirmed = confirmedAnimalIds(clip);
    const removePetId = "removePetId" in input ? input.removePetId : null;
    if (removePetId && !(expected?.petIds ?? confirmed).includes(removePetId))
      throw conflict;

    const scope = and(
      eq(recordings.id, clip.id),
      eq(recordings.householdId, ctx.householdId),
      expected
        ? and(
            isNull(recordings.identityReviewedAt),
            isNull(recordings.petId),
            sql`json_array_length(${recordings.petIds}) = 0`,
            eq(recordings.recognition, current!),
          )
        : removePetId || "petId" in input
          ? and(
              eq(recordings.petIds, clip.petIds),
              clip.petId ? eq(recordings.petId, clip.petId) : isNull(recordings.petId),
              clip.identityReviewedAt
                ? eq(recordings.identityReviewedAt, clip.identityReviewedAt)
                : isNull(recordings.identityReviewedAt),
              current ? eq(recordings.recognition, current) : isNull(recordings.recognition),
            )
          : undefined,
    );
    if ("rejectSuggestion" in input || (removePetId && expected)) {
      // A dismissed guess never confirms the other animals. Keep the reference
      // revision so a fresh guess waits for new training evidence.
      const matches = removePetId
        ? current!.matches.filter((m) => m.petId !== removePetId)
        : [];
      const updated = await db
        .update(recordings)
        .set({
          recognition: {
            ...current!,
            matches,
            status: matches.length ? "matched" : "uncertain",
            reason: matches.length ? "Remaining guesses await review." : "Guess dismissed by a reviewer.",
          },
        })
        .where(scope)
        .returning({ id: recordings.id });
      if (!updated.length) throw conflict;
      return Response.json({ saved: true });
    }
    const petIds = [
      ...new Set(
        removePetId
          ? confirmed.filter((petId) => petId !== removePetId)
          : "petIds" in input
            ? input.petIds
            : "petId" in input && input.petId
              ? [input.petId]
              : [],
      ),
    ];
    for (const petId of petIds) {
      const [pet] = await db
        .select()
        .from(pets)
        .where(and(eq(pets.id, petId), eq(pets.householdId, ctx.householdId)));
      if (!pet) throw new HttpError(404, "Animal not found.");
    }
    // Older clients send a single pet ID, or null, for an entire moment.
    // They cannot safely change a moment that has more than one label.
    if ("petId" in input && (confirmed.length > 1 ||
        (!confirmed.length && !clip.identityReviewedAt && (current?.matches.length ?? 0) > 1)))
      throw conflict;

    const changed = await db
      .update(recordings)
      .set({
        petId: petIds[0] ?? null,
        petIds,
        animalReview:
          "noAnimals" in input
            ? "none"
            : petIds.length
              ? "animals"
              : "unidentified",
        identityReviewedBy: ctx.user.id,
        identityReviewedAt: new Date(),
      })
      .where(scope)
      .returning({ id: recordings.id });
    if (!changed.length) throw conflict;
    return Response.json({ saved: true });
  } catch (e) {
    return apiError(e);
  }
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await household(request.headers);
    const [clip] = await db
      .select()
      .from(recordings)
      .where(
        and(
          eq(recordings.id, (await params).id),
          eq(recordings.householdId, ctx.householdId),
        ),
      );
    if (!clip) throw new HttpError(404, "Moment not found in your household.");
    const base = publicAppURL();
    if (!base)
      throw new HttpError(
        503,
        "The server sharing address needs configuration.",
      );
    const { filename: privateFilename, ...recording } = clip;
    void privateFilename;
    return Response.json(
      {
        recording,
        shareUrl: new URL(`/moments/${clip.id}`, base).href,
        localOnly: ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname),
        lanOnly:
          /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(base.hostname) ||
          base.hostname.endsWith(".local"),
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    return apiError(e);
  }
}
