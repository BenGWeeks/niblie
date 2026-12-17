import { and, eq } from "drizzle-orm";
import { household, HttpError } from "./access";
import { db } from "./db";
import { foods } from "./schema";
export async function foodAccess(request: Request, id: string) {
  const ctx = await household(request.headers);
  const [food] = await db
    .select()
    .from(foods)
    .where(and(eq(foods.id, id), eq(foods.householdId, ctx.householdId)));
  if (!food) throw new HttpError(404, "Food not found.");
  return { ctx, food };
}
