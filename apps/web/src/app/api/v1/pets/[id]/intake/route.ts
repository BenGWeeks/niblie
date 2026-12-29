import { and, desc, eq, gte, lte, isNotNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { apiError, HttpError, sameOrigin, requireEditor } from "@/lib/access";
import { petAccess } from "@/lib/pet-access";
import { foods, pets, petWeights, recordings } from "@/lib/schema";
import { dailyGuide, intakeDays } from "@/lib/intake";

type Context = { params: Promise<{ id: string }> };
async function choices(householdId: string) {
  const rows = await db
    .select({ id: foods.id, name: foods.name, nutrition: foods.nutrition })
    .from(foods)
    .where(eq(foods.householdId, householdId));
  return rows.flatMap(({ id, name, nutrition: n }) =>
    n.reviewed && n.energyKcalPer100g
      ? [{ id, name, energy: n.energyKcalPer100g }]
      : [],
  );
}
export async function GET(request: Request, { params }: Context) {
  try {
    const {
      pet,
      ctx: { householdId },
    } = await petAccess(request, (await params).id);
    const zone = new URL(request.url).searchParams.get("timeZone") ?? "UTC";
    try {
      new Intl.DateTimeFormat("en", { timeZone: zone });
    } catch {
      throw new HttpError(400, "Invalid time zone.");
    }
    const now = new Date();
    const [weights, food, clips] = await Promise.all([
      db
        .select({ grams: petWeights.grams })
        .from(petWeights)
        .where(
          and(
            eq(petWeights.householdId, householdId),
            eq(petWeights.petId, pet.id),
            lte(petWeights.measuredAt, now),
          ),
        )
        .orderBy(desc(petWeights.measuredAt), desc(petWeights.createdAt))
        .limit(1),
      choices(householdId),
      db
        .select({
          startedAt: recordings.startedAt,
          identityReviewedAt: recordings.identityReviewedAt,
          animalReview: recordings.animalReview,
          petIds: recordings.petIds,
          petId: recordings.petId,
          bowlEstimates: recordings.bowlEstimates,
        })
        .from(recordings)
        .where(
          and(
            eq(recordings.householdId, householdId),
            gte(recordings.startedAt, new Date(+now - 8 * 86400000)),
            isNotNull(recordings.bowlEstimates),
          ),
        ),
    ]);
    const weight = weights[0]?.grams ?? pet.weightKg;
    const plan = pet.intakePlan;
    const energy =
      plan && "foodId" in plan
        ? food.find((f) => f.id === plan.foodId)?.energy
        : undefined;
    return Response.json(
      {
        days: intakeDays(clips, pet.id, zone, now),
        target: dailyGuide(pet.species, weight, plan, energy),
        weight,
        plan,
        foods: food,
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    return apiError(e);
  }
}
const input = z
  .union([
    z.object({ manual: z.number().positive().max(100000) }).strict(),
    z
      .object({
        foodId: z.string().min(1),
        activity: z.enum(["lower", "regular"]),
        adult: z.literal(true),
      })
      .strict(),
  ])
  .nullable();
export async function PATCH(request: Request, { params }: Context) {
  try {
    sameOrigin(request);
    const { pet, ctx } = await petAccess(request, (await params).id);
    requireEditor(ctx.role);
    const plan = input.parse(await request.json());
    if (
      plan &&
      "foodId" in plan &&
      (!["dog", "cat"].includes(pet.species.toLowerCase()) ||
        !(await choices(ctx.householdId)).some((f) => f.id === plan.foodId))
    )
      throw new HttpError(400, "Check the animal and food.");
    await db
      .update(pets)
      .set({ intakePlan: plan })
      .where(and(eq(pets.id, pet.id), eq(pets.householdId, ctx.householdId)));
    return Response.json({ saved: true });
  } catch (e) {
    return apiError(e);
  }
}
