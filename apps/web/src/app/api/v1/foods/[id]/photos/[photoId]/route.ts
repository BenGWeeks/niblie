import { readFile, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { and, eq } from "drizzle-orm";
import { apiError, HttpError, requireEditor, sameOrigin } from "@/lib/access";
import { foodAccess } from "@/lib/food-access";
import { db } from "@/lib/db";
import { foodPhotos } from "@/lib/schema";
type Context = { params: Promise<{ id: string; photoId: string }> };
async function access(request: Request, params: Context["params"]) {
  const { id, photoId } = await params,
    { food, ctx } = await foodAccess(request, id);
  const [photo] = await db
    .select()
    .from(foodPhotos)
    .where(
      and(
        eq(foodPhotos.id, photoId),
        eq(foodPhotos.foodId, food.id),
        eq(foodPhotos.householdId, ctx.householdId),
      ),
    );
  if (
    !photo ||
    !/^[a-f0-9-]+\.webp$/.test(photo.filename) ||
    !/^[a-f0-9-]+\.original\.(jpg|png|webp|heic)$/.test(photo.originalFilename)
  )
    throw new HttpError(404, "Packaging photo not found.");
  return { ctx, photo };
}
export async function GET(request: Request, { params }: Context) {
  try {
    const { photo } = await access(request, params),
      original = new URL(request.url).searchParams.get("original") === "1";
    const bytes = await readFile(
      /* turbopackIgnore: true */ resolve(
        /* turbopackIgnore: true */ process.env.FOOD_PHOTOS_DIR ??
          "./data/food-photos",
        original ? photo.originalFilename : photo.filename,
      ),
    ).catch(() => null);
    if (!bytes) throw new HttpError(404, "Photo unavailable.");
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": original ? photo.originalMime : "image/webp",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        ...(original
          ? {
              "Content-Disposition": `attachment; filename="packaging-${photo.role}.${photo.originalFilename.split(".").at(-1)}"`,
            }
          : {}),
      },
    });
  } catch (e) {
    return apiError(e);
  }
}
export async function DELETE(request: Request, { params }: Context) {
  try {
    sameOrigin(request);
    const { ctx, photo } = await access(request, params);
    requireEditor(ctx.role);
    await db.delete(foodPhotos).where(eq(foodPhotos.id, photo.id));
    const dir = resolve(
      /* turbopackIgnore: true */ process.env.FOOD_PHOTOS_DIR ??
        "./data/food-photos",
    );
    await Promise.all([
      rm(resolve(dir, photo.filename), { force: true }),
      rm(resolve(dir, photo.originalFilename), { force: true }),
    ]);
    return Response.json({ deleted: true });
  } catch (e) {
    return apiError(e);
  }
}
