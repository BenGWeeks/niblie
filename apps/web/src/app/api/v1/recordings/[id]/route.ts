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
    const input = z
      .union([z.object({ noAnimals: z.literal(true) }).strict(), z.object({ petIds: z.array(z.uuid()).max(20) }).strict(), z.object({ petId: z.uuid().nullable() }).strict()])
      .parse(await request.json());
    const petIds = [...new Set("petIds" in input ? input.petIds : "petId" in input && input.petId ? [input.petId] : [])];
    for (const petId of petIds) {
      const [pet] = await db
        .select()
        .from(pets)
        .where(and(eq(pets.id, petId), eq(pets.householdId, ctx.householdId)));
      if (!pet) throw new HttpError(404, "Animal not found.");
    }
    await db
      .update(recordings)
      .set({
        petId: petIds[0] ?? null,
        petIds,
        animalReview: "noAnimals" in input ? "none" : petIds.length ? "animals" : "unidentified",
        identityReviewedBy: ctx.user.id,
        identityReviewedAt: new Date(),
      })
      .where(eq(recordings.id, clip.id));
    return Response.json({ saved: true });
  } catch (e) {
    return apiError(e);
  }
}
