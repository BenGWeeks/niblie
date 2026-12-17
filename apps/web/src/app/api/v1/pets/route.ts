import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { apiError, household, requireEditor, sameOrigin } from "@/lib/access";
import { db } from "@/lib/db";
import { pets } from "@/lib/schema";
export const petInput = z.object({
  name: z.string().trim().min(1).max(80),
  species: z.string().trim().min(1).max(40),
  sex: z.enum(["unknown", "male", "female"]).default("unknown"),
  breed: z.string().trim().max(100).optional(),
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
    return Response.json({
      pets: await db
        .select()
        .from(pets)
        .where(eq(pets.householdId, householdId)),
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
