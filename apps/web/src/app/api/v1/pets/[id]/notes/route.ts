import { randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { apiError, requireEditor, sameOrigin } from "@/lib/access";
import { petAccess } from "@/lib/pet-access";
import { db } from "@/lib/db";
import { petNotes } from "@/lib/schema";
type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, { params }: Context) {
  try {
    const { pet, ctx } = await petAccess(request, (await params).id);
    return Response.json({
      notes: await db
        .select({
          id: petNotes.id,
          occurredOn: petNotes.occurredOn,
          body: petNotes.body,
          source: petNotes.source,
        })
        .from(petNotes)
        .where(
          and(
            eq(petNotes.petId, pet.id),
            eq(petNotes.householdId, ctx.householdId),
          ),
        )
        .orderBy(desc(petNotes.occurredOn)),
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
        occurredOn: z.iso.date(),
        body: z.string().trim().min(1).max(10000),
        source: z.string().trim().max(200).default(""),
      })
      .parse(await request.json());
    await db.insert(petNotes).values({
      ...data,
      id: randomUUID(),
      petId: pet.id,
      householdId: ctx.householdId,
      addedBy: ctx.user.id,
      createdAt: new Date(),
    });
    return Response.json({ saved: true }, { status: 201 });
  } catch (e) {
    return apiError(e);
  }
}
