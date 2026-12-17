import { randomUUID } from "node:crypto";
import { mkdir, writeFile, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { and, eq, sql } from "drizzle-orm";
import sharp from "sharp";
import { z } from "zod";
import { apiError, HttpError, requireEditor, sameOrigin } from "@/lib/access";
import { boundedFormData } from "@/lib/bounded-request";
import { foodAccess } from "@/lib/food-access";
import { db } from "@/lib/db";
import { foodPhotos } from "@/lib/schema";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    sameOrigin(request);
    const { food, ctx } = await foodAccess(request, (await params).id);
    requireEditor(ctx.role);
    if (Number(request.headers.get("content-length")) > 17 * 1024 * 1024)
      throw new HttpError(413, "Choose a photo smaller than 16 MB.");
    const [count] = await db
      .select({ count: sql<number>`count(*)` })
      .from(foodPhotos)
      .where(
        and(
          eq(foodPhotos.foodId, food.id),
          eq(foodPhotos.householdId, ctx.householdId),
        ),
      );
    if (count.count >= 12)
      throw new HttpError(
        400,
        "Keep up to 12 packaging photos per food. Remove an older photo first.",
      );
    const form = await boundedFormData(request,17*1024*1024),
      file = form.get("photo"),
      role = z.enum(["front", "label"]).parse(form.get("role"));
    if (!(file instanceof File) || !file.size || file.size > 16 * 1024 * 1024)
      throw new HttpError(400, "Choose a photo smaller than 16 MB.");
    const original = Buffer.from(await file.arrayBuffer()),
      metadata = await sharp(original, { limitInputPixels: 40000000 })
        .metadata()
        .catch(() => null);
    const formats: Record<string, { extension: string; mime: string }> = {
      jpeg: { extension: "jpg", mime: "image/jpeg" },
      png: { extension: "png", mime: "image/png" },
      webp: { extension: "webp", mime: "image/webp" },
      heif: { extension: "heic", mime: "image/heic" },
    };
    const format = metadata?.format ? formats[metadata.format] : undefined;
    if (
      !format ||
      !metadata?.width ||
      !metadata.height ||
      metadata.width * metadata.height > 40000000
    )
      throw new HttpError(400, "Choose a readable photo up to 40 megapixels.");
    const supplied = form.get("preview");
    if (supplied instanceof File && supplied.size > 16 * 1024 * 1024)
      throw new HttpError(400, "Preview is too large.");
    const preview =
      metadata.format === "heif" && supplied instanceof File
        ? Buffer.from(await supplied.arrayBuffer())
        : original;
    const bytes = await sharp(preview, { limitInputPixels: 40000000 })
      .rotate()
      .resize(1800, 1800, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 94 })
      .toBuffer()
      .catch(() => null);
    if (!bytes)
      throw new HttpError(
        400,
        "This photo could not be decoded. Try JPEG, PNG or WebP.",
      );
    const id = randomUUID(),
      filename = id + ".webp",
      originalFilename = id + ".original." + format.extension,
      dir = resolve(
        /* turbopackIgnore: true */ process.env.FOOD_PHOTOS_DIR ??
          "./data/food-photos",
      );
    await mkdir(dir, { recursive: true });
    await writeFile(/* turbopackIgnore: true */ resolve(dir, filename), bytes, {
      mode: 0o600,
    });
    try {
      await writeFile(
        /* turbopackIgnore: true */ resolve(dir, originalFilename),
        original,
        { mode: 0o600 },
      );
      await db
        .insert(foodPhotos)
        .values({
          id,
          householdId: ctx.householdId,
          foodId: food.id,
          role,
          filename,
          originalFilename,
          originalMime: format.mime,
          addedBy: ctx.user.id,
          createdAt: new Date(),
        });
    } catch (e) {
      await Promise.all([
        rm(resolve(dir, filename), { force: true }),
        rm(resolve(dir, originalFilename), { force: true }),
      ]);
      throw e;
    }
    return Response.json({ id }, { status: 201 });
  } catch (e) {
    return apiError(e);
  }
}
