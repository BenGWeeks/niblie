import { randomUUID } from "node:crypto";
import { eq, getTableColumns, sql } from "drizzle-orm";
import { z } from "zod";
import { apiError, household, requireEditor, sameOrigin } from "@/lib/access";
import { db } from "@/lib/db";
import { pets } from "@/lib/schema";
export const petInput = z.object({
  name: z.string().trim().min(1).max(80),
  species: z.string().trim().min(1).max(40),
  sex: z.enum(["unknown", "male", "female"]).default("unknown"),
  breed: z.string().trim().max(100).optional(),
  identifyingFeatures: z.string().trim().max(500).optional(),
  notes: z.string().max(2000).optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default("#0f766e"),
  weightKg: z.number().min(0.001).max(2000).optional(),
});
export async function GET(request: Request) {
  try {
    const { householdId } = await household(request.headers);
    const rows = await db
      .select({
        ...getTableColumns(pets),
        // Literal qualified identifiers preserve correlation: Drizzle strips
        // column qualifiers in single-table select expressions.
        galleryCount:
          sql<number>`(select count(*) from pet_reference_photo photo
            where photo.pet_id = "pet"."id" and photo.household_id = "pet"."household_id")`.mapWith(
            Number,
          ),
        taggedMomentCount: sql<number>`(select count(*) from recording clip
            where clip.household_id = "pet"."household_id" and clip.animal_review <> 'none'
            and ((json_array_length(clip.pet_ids) > 0 and exists
              (select 1 from json_each(clip.pet_ids) where value = "pet"."id"))
              or (json_array_length(clip.pet_ids) = 0 and clip.pet_id = "pet"."id")))`.mapWith(
          Number,
        ),
        latestWeightGrams: sql<
          number | null
        >`coalesce((select weight.grams from pet_weight weight
            where weight.pet_id = "pet"."id" and weight.household_id = "pet"."household_id"
            order by weight.measured_at desc, weight.created_at desc, weight.id desc limit 1), "pet"."weight_grams")`,
      })
      .from(pets)
      .where(eq(pets.householdId, householdId));
    return Response.json({
      pets: rows.map(
        ({ galleryCount, taggedMomentCount, latestWeightGrams, ...pet }) => ({
          ...pet,
          stats: { galleryCount, taggedMomentCount, latestWeightGrams },
        }),
      ),
    });
  } catch (e) {
    return apiError(e);
  }
}
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const { householdId, role } = await household(request.headers);
    requireEditor(role);
    const data = petInput.parse(await request.json());
    const pet = {
      ...data,
      id: randomUUID(),
      householdId,
      weightKg: data.weightKg ? Math.round(data.weightKg * 1000) : null,
      createdAt: new Date(),
    };
    await db.insert(pets).values(pet);
    return Response.json({ pet }, { status: 201 });
  } catch (e) {
    return apiError(e);
  }
}
