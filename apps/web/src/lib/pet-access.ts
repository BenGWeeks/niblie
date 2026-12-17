import { and, eq } from "drizzle-orm";
import { household, HttpError } from "./access";
import { db } from "./db";
import { pets } from "./schema";
export async function petAccess(request: Request, id: string) {
  const ctx = await household(request.headers);
  const [pet] = await db
    .select()
    .from(pets)
    .where(and(eq(pets.id, id), eq(pets.householdId, ctx.householdId)));
  if (!pet) throw new HttpError(404, "Animal not found.");
  return { ctx, pet };
}
