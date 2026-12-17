import { randomUUID } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { apiError, requireEditor, sameOrigin } from "@/lib/access";
import { petAccess } from "@/lib/pet-access";
import { db } from "@/lib/db";
import { petWeights } from "@/lib/schema";
type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, { params }: Context) {
  try {
    const { pet, ctx } = await petAccess(request, (await params).id);
    return Response.json({
      weights: await db
        .select({
          id: petWeights.id,
          grams: petWeights.grams,
          measuredAt: petWeights.measuredAt,
        })
        .from(petWeights)
        .where(
          and(
            eq(petWeights.petId, pet.id),
            eq(petWeights.householdId, ctx.householdId),
          ),
        )
        .orderBy(asc(petWeights.measuredAt)),
    });
  } catch (e) {
    return apiError(e);
  }
}
export async function POST(request: Request, { params }: Context) {
  try {
    sameOrigin(request);
    const { pet, ctx } = await petAccess(request, (await params).id);
    requireEditor(ctx.role);
    const data = z
      .object({
        kg: z.number().min(0.001).max(2000),
        measuredAt: z.iso
          .datetime({ offset: true })
          .refine((v) => new Date(v).getTime() <= Date.now() + 60000),
      })
      .parse(await request.json());
    await db
      .insert(petWeights)
      .values({
        id: randomUUID(),
        petId: pet.id,
        householdId: ctx.householdId,
        grams: Math.round(data.kg * 1000),
        measuredAt: new Date(data.measuredAt),
        addedBy: ctx.user.id,
        createdAt: new Date(),
      });
    return Response.json({ saved: true }, { status: 201 });
  } catch (e) {
    return apiError(e);
  }
}
