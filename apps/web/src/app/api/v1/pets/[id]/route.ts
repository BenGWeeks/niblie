import { eq } from "drizzle-orm";
import { z } from "zod";
import { apiError, requireEditor, sameOrigin } from "@/lib/access";
import { petAccess } from "@/lib/pet-access";
import { db } from "@/lib/db";
import { pets } from "@/lib/schema";
type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, { params }: Context) {
  try {
    const { pet, ctx } = await petAccess(request, (await params).id);
    return Response.json({
      pet,
      canEdit: ctx.role
        .split(",")
        .some((r) => r === "owner" || r === "admin" || r === "editor"),
    });
  } catch (e) {
    return apiError(e);
  }
}
export async function PATCH(request: Request, { params }: Context) {
  try {
    sameOrigin(request);
    const { pet, ctx } = await petAccess(request, (await params).id);
    requireEditor(ctx.role);
    const data = z
      .object({
        name: z.string().trim().min(1).max(80).optional(),
        dateOfBirth: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .refine((v) => {
            const d = new Date(v + "T00:00:00Z");
            return (
              Number.isFinite(d.getTime()) &&
              d.toISOString().slice(0, 10) === v &&
              d <= new Date()
            );
          }, "Enter a valid date in the past.")
          .nullable()
          .optional(),
        sex: z.enum(["unknown", "male", "female"]).optional(),
        targetWeightKg: z.number().min(0.001).max(2000).nullable().optional(),
        identifyingFeatures: z.string().trim().max(500).optional(),
        notes: z.string().max(2000).optional(),
      })
      .parse(await request.json());
    const { targetWeightKg, ...details } = data;
    await db
      .update(pets)
      .set({
        ...details,
        ...(targetWeightKg !== undefined
          ? {
              targetWeightGrams:
                targetWeightKg === null
                  ? null
                  : Math.round(targetWeightKg * 1000),
            }
          : {}),
      })
      .where(eq(pets.id, pet.id));
    return Response.json({ saved: true });
  } catch (e) {
    return apiError(e);
  }
}
