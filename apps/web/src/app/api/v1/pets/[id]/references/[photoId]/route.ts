import { readFile, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { apiError, HttpError, requireEditor, sameOrigin } from "@/lib/access";
import { petAccess } from "@/lib/pet-access";
import { db } from "@/lib/db";
import { petPhotos, pets } from "@/lib/schema";
type Context = { params: Promise<{ id: string; photoId: string }> };
async function find(request: Request, params: Context["params"]) {
  const { id, photoId } = await params;
  const { ctx, pet } = await petAccess(request, id);
  const [photo] = await db
    .select()
    .from(petPhotos)
    .where(
      and(
        eq(petPhotos.id, photoId),
        eq(petPhotos.petId, pet.id),
        eq(petPhotos.householdId, ctx.householdId),
      ),
    );
  if (!photo || !/^[-a-f0-9]{36}\.webp$/.test(photo.filename))
    throw new HttpError(404, "Photo not found.");
  return {
    ctx,
    photo,
    path: resolve(
      process.env.PET_REFERENCE_DIR ?? "./data/pet-references",
      photo.filename,
    ),
  };
}
export async function GET(request: Request, { params }: Context) {
  try {
    const { path, photo } = await find(request, params);
    const original = new URL(request.url).searchParams.get("original") === "1";
    if (
      original &&
      (!photo.originalFilename ||
        !/^[a-f0-9-]{36}\.original\.(jpg|png|webp|heic)$/.test(
          photo.originalFilename,
        ))
    )
      throw new HttpError(
        404,
        "Original is not available for this earlier upload.",
      );
    const target = original
      ? resolve(
          process.env.PET_REFERENCE_DIR ?? "./data/pet-references",
          photo.originalFilename!,
        )
      : path;
    const bytes = await readFile(/* turbopackIgnore: true */ target).catch(
      () => null,
    );
    if (!bytes) throw new HttpError(404, "Photo not found.");
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": original ? photo.originalMime! : "image/webp",
        ...(original
          ? {
              "Content-Disposition": `attachment; filename="${photo.originalFilename}"`,
            }
          : {}),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    return apiError(e);
  }
}
export async function DELETE(request: Request, { params }: Context) {
  try {
    sameOrigin(request);
    const { ctx, photo, path } = await find(request, params);
    requireEditor(ctx.role);
    await db.delete(petPhotos).where(eq(petPhotos.id, photo.id));
    await rm(/* turbopackIgnore: true */ path, { force: true });
    if (
      photo.originalFilename &&
      /^[a-f0-9-]{36}\.original\.(jpg|png|webp|heic)$/.test(
        photo.originalFilename,
      )
    )
      await rm(
        /* turbopackIgnore: true */ resolve(
          process.env.PET_REFERENCE_DIR ?? "./data/pet-references",
          photo.originalFilename,
        ),
        { force: true },
      );
    return Response.json({ deleted: true });
  } catch (e) {
    return apiError(e);
  }
}
export async function PATCH(request: Request, { params }: Context) {
  try {
    sameOrigin(request);
    const { ctx, photo } = await find(request, params);
    requireEditor(ctx.role);
    const data = z
      .object({ approved: z.boolean().optional(), petId: z.uuid().optional() })
      .refine((v) => v.approved !== undefined || v.petId !== undefined)
      .parse(await request.json());
    if (data.petId) {
      const [pet] = await db
        .select()
        .from(pets)
        .where(
          and(eq(pets.id, data.petId), eq(pets.householdId, ctx.householdId)),
        );
      if (!pet) throw new HttpError(404, "Animal not found.");
      data.approved = false;
    }
    await db.update(petPhotos).set(data).where(eq(petPhotos.id, photo.id));
    return Response.json({ saved: true });
  } catch (e) {
    return apiError(e);
  }
}
