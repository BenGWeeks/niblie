import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { apiError, HttpError, requireEditor, sameOrigin } from "@/lib/access";
import { petAccess } from "@/lib/pet-access";
import { db } from "@/lib/db";
import { petNotes } from "@/lib/schema";
type Context = { params: Promise<{ id: string; noteId: string }> };
async function access(request: Request, context: Context) {
  sameOrigin(request);
  const { id, noteId } = await context.params;
  const { pet, ctx } = await petAccess(request, id);
  requireEditor(ctx.role);
  const scope = and(
    eq(petNotes.id, noteId),
    eq(petNotes.petId, pet.id),
    eq(petNotes.householdId, ctx.householdId),
  );
  const [note] = await db
    .select({ id: petNotes.id })
    .from(petNotes)
    .where(scope);
  if (!note) throw new HttpError(404, "Note not found.");
  return scope;
}
export async function PATCH(request: Request, context: Context) {
  try {
    const scope = await access(request, context);
    const data = z
      .object({
        occurredOn: z.iso.date(),
        body: z.string().trim().min(1).max(10000),
        source: z.string().trim().max(200),
      })
      .strict()
      .parse(await request.json());
    await db.update(petNotes).set(data).where(scope);
    return Response.json({ saved: true });
  } catch (e) {
    return apiError(e);
  }
}
export async function DELETE(request: Request, context: Context) {
  try {
    await db.delete(petNotes).where(await access(request, context));
    return Response.json({ saved: true });
  } catch (e) {
    return apiError(e);
  }
}
