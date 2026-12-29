import { rememberReview, undoReview } from "@/lib/review-undo";
import { publicAppURL } from "@/lib/app-url";
import { and, eq } from "drizzle-orm";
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
import {
  pendingGuess,
  reviewFields,
  unchangedLabels,
} from "@/lib/training-review";
import { confirmedAnimalIds } from "@/lib/types";
import { skipReview } from "@/lib/adaptive-review";
import { reviewTarget, decideStill } from "@/lib/still-review";
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    sameOrigin(request);
    const ctx = await household(request.headers);
    requireEditor(ctx.role);
    const body = await request.json();
    if (
      z
        .object({ keep: z.literal(true) })
        .strict()
        .safeParse(body).success
    ) {
      const kept = await db
        .update(recordings)
        .set({ routineRule: null, routineMatch: false })
        .where(
          and(
            eq(recordings.id, (await params).id),
            eq(recordings.householdId, ctx.householdId),
          ),
        )
        .returning({ id: recordings.id });
      if (!kept.length) throw new HttpError(404, "Moment not found.");
      return Response.json({ saved: true });
    }
    const [clip] = await db
      .select(reviewFields)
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
    const expectedReview = z
      .object({
        reviewedAt: z.iso.datetime().nullable(),
        petIds: z.array(z.uuid()).max(20),
        animalReview: z.enum(["unidentified", "animals", "none"]),
      })
      .strict();
    const input = z
      .union([
        z.object({ undo: z.uuid() }).strict(),
        z
          .object({
            skip: z.literal(true),
            target: z.string().max(160).nullable(),
            expectedGuess,
          })
          .strict(),
        z
          .object({
            still: z
              .object({
                target: z.string().min(1).max(160),
                petId: z.uuid().nullable(),
              })
              .strict(),
            expectedGuess,
          })
          .strict(),
        z
          .object({
            rejectSuggestion: z.literal(true),
            tryAnother: z.literal(true).optional(),
            expectedGuess,
          })
          .strict(),
        z
          .object({
            noAnimals: z.literal(true),
            expectedGuess: expectedGuess.optional(),
            expectedReview: expectedReview.optional(),
          })
          .strict(),
        z
          .object({
            petIds: z.array(z.uuid()).max(20),
            expectedGuess: expectedGuess.optional(),
            expectedReview: expectedReview.optional(),
          })
          .strict(),
        z
          .object({
            removePetId: z.uuid(),
            expectedGuess: expectedGuess.optional(),
          })
          .strict(),
        z.object({ petId: z.uuid().nullable() }).strict(),
      ])
      .parse(body);
    const expected = "expectedGuess" in input ? input.expectedGuess : undefined;
    const review = "expectedReview" in input ? input.expectedReview : undefined;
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
    if ("undo" in input) {
      if (!(await undoReview(ctx.user.id, clip, input.undo))) throw conflict;
      return Response.json({ saved: true });
    }
    const confirmed = confirmedAnimalIds(clip);
    if (
      review &&
      (expected ||
        (clip.identityReviewedAt?.toISOString() ?? null) !==
          review.reviewedAt ||
        clip.animalReview !== review.animalReview ||
        JSON.stringify(confirmed) !== JSON.stringify(review.petIds) ||
        (!clip.identityReviewedAt &&
          !confirmed.length &&
          clip.animalReview !== "none" &&
          current?.status === "matched" &&
          current.matches.length))
    )
      throw conflict;
    const removePetId = "removePetId" in input ? input.removePetId : null;
    if (removePetId && !(expected?.petIds ?? confirmed).includes(removePetId))
      throw conflict;

    const scope = and(
      unchangedLabels(clip),
      expected ? pendingGuess : undefined,
    );
    if ("skip" in input) {
      if (
        !expected ||
        !current ||
        clip.identityReviewedAt ||
        confirmed.length ||
        (reviewTarget(current)?.key ?? null) !== input.target
      )
        throw conflict;
      const recognition = skipReview(current, crypto.randomUUID());
      if (!recognition) return Response.json({ saved: false, retry: false });
      const updated = await db
        .update(recordings)
        .set({ recognition })
        .where(scope)
        .returning({ id: recordings.id });
      if (!updated.length) throw conflict;
      return Response.json({ saved: true, retry: !!recognition.recoveryId });
    }
    if ("still" in input) {
      const decided = current && decideStill(current, input.still);
      if (!decided || expected?.petIds.length !== current?.matches.length)
        throw conflict;
      // Only a household pet can be attached. The trusted crop comes from
      // the row above, never from a client-supplied box or file path.
      for (const id of decided.confirmed) {
        const [pet] = await db
          .select({ id: pets.id })
          .from(pets)
          .where(and(eq(pets.id, id), eq(pets.householdId, ctx.householdId)));
        if (!pet) throw new HttpError(404, "Animal not found.");
      }
      const updated = await db
        .update(recordings)
        .set({
          routineRule: null,
          routineMatch: false,
          recognition: decided.recognition,
          ...(decided.confirmed.length
            ? {
                petId: decided.confirmed[0],
                petIds: decided.confirmed,
                animalReview: "animals" as const,
                identityReviewedBy: ctx.user.id,
                identityReviewedAt: new Date(),
              }
            : {}),
        })
        .where(scope)
        .returning(reviewFields);
      if (!updated.length) throw conflict;
      return Response.json({
        saved: true,
        undo: rememberReview(ctx.user.id, clip, updated[0]),
        retry: decided.retry,
      });
    }
    // A whole-recording vote from an older app must not replace a partial
    // review of another animal. Explicit edits use the current human labels.
    if (current?.stillLabels?.length && current.matches.length && !review)
      throw conflict;
    if ("rejectSuggestion" in input || (removePetId && expected)) {
      // A group rejection cannot tell us which animal was wrong.
      const matches = removePetId
        ? current!.matches.filter((m) => m.petId !== removePetId)
        : [];
      const rejected =
        removePetId ??
        ("tryAnother" in input &&
        input.tryAnother &&
        expected?.petIds.length === 1
          ? expected.petIds[0]
          : undefined);
      const retryRequested = !!rejected && !matches.length;
      const updated = await db
        .update(recordings)
        .set({
          routineRule: null,
          routineMatch: false,
          recognition: {
            ...current!,
            trainingState: undefined,
            ...(rejected
              ? {
                  excludedPetIds: Array.from(
                    new Set([...(current!.excludedPetIds ?? []), rejected]),
                  ),
                  retryRequested,
                }
              : {}),
            matches,
            status: matches.length ? "matched" : "uncertain",
            reason: matches.length
              ? "Remaining guesses await review."
              : retryRequested
                ? "Looking for a different match."
                : "Guess dismissed by a reviewer.",
          },
        })
        .where(scope)
        .returning(reviewFields);
      if (!updated.length) throw conflict;
      return Response.json({
        saved: true,
        undo: expected
          ? rememberReview(ctx.user.id, clip, updated[0])
          : undefined,
      });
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
    if (
      "petId" in input &&
      (confirmed.length > 1 ||
        (!confirmed.length &&
          !clip.identityReviewedAt &&
          (current?.matches.length ?? 0) > 1))
    )
      throw conflict;

    const changed = await db
      .update(recordings)
      .set({
        routineRule: null,
        routineMatch: false,
        ...(current?.stillLabels?.length
          ? {
              recognition: {
                ...current,
                matches: [],
                stillLabels: current.stillLabels.filter((label) =>
                  petIds.includes(label.petId),
                ),
              },
            }
          : {}),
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
      .returning(reviewFields);
    if (!changed.length) throw conflict;
    return Response.json({
      saved: true,
      undo: expected
        ? rememberReview(ctx.user.id, clip, changed[0])
        : undefined,
    });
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
