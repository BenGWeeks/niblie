import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { and, desc, eq, sql } from "drizzle-orm";
import sharp from "sharp";
import { apiError, HttpError, requireEditor, sameOrigin } from "@/lib/access";
import { petAccess } from "@/lib/pet-access";
import { db } from "@/lib/db";
import { petPhotos } from "@/lib/schema";
type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, { params }: Context) {
  try {
    const { pet, ctx } = await petAccess(request, (await params).id);
    return Response.json({
      photos: await db
        .select({
          id: petPhotos.id,
          createdAt: petPhotos.createdAt,
          width: petPhotos.width,
          height: petPhotos.height,
          approved: petPhotos.approved,
          hasOriginal:
            sql<boolean>`${petPhotos.originalFilename} IS NOT NULL`.mapWith(
              Boolean,
            ),
        })
        .from(petPhotos)
        .where(
          and(
            eq(petPhotos.petId, pet.id),
            eq(petPhotos.householdId, ctx.householdId),
          ),
        )
        .orderBy(desc(petPhotos.createdAt)),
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
    if (Number(request.headers.get("content-length")) > 17 * 1024 * 1024)
      throw new HttpError(413, "Choose a photo smaller than 16 MB.");
    const form = await request.formData();
    const file = form.get("photo");
    if (!(file instanceof File) || !file.size || file.size > 16 * 1024 * 1024)
      throw new HttpError(400, "Choose a photo smaller than 16 MB.");
    const original = Buffer.from(await file.arrayBuffer());
    const metadata = await sharp(original, { limitInputPixels: 40000000 })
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
      !metadata ||
      !format ||
      !metadata.width ||
      !metadata.height ||
      metadata.width * metadata.height > 40000000
    )
      throw new HttpError(
        400,
        "Choose a readable photograph (up to 40 megapixels).",
      );
    // HEIC originals can be retained alongside an authenticated importer-supplied
    // preview when this host's libvips lacks the HEVC decoder. Never replace the original.
    const suppliedPreview = form.get("preview");
    if (
      suppliedPreview instanceof File &&
      suppliedPreview.size > 16 * 1024 * 1024
    )
      throw new HttpError(400, "Preview is too large.");
    const previewSource =
      metadata.format === "heif" && suppliedPreview instanceof File
        ? Buffer.from(await suppliedPreview.arrayBuffer())
        : original;
    const bytes = await sharp(previewSource, {
      limitInputPixels: 40000000,
    })
      .rotate()
      .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 92 })
      .toBuffer()
      .catch(() => null);
    if (!bytes)
      throw new HttpError(400, "Choose a readable JPEG, PNG or WebP photo.");
    const id = randomUUID(),
      filename = id + ".webp",
      originalFilename = id + ".original." + format.extension,
      dir = resolve(
        /* turbopackIgnore: true */ process.env.PET_REFERENCE_DIR ??
          "./data/pet-references",
      );
    await mkdir(dir, { recursive: true });
    await writeFile(/* turbopackIgnore: true */ resolve(dir, filename), bytes, {
      mode: 0o600,
    });
    await writeFile(
      /* turbopackIgnore: true */ resolve(dir, originalFilename),
      original,
      { mode: 0o600 },
    );
    await db.insert(petPhotos).values({
      id,
      filename,
      originalFilename,
      originalMime: format.mime,
      width: metadata.width,
      height: metadata.height,
      petId: pet.id,
      householdId: ctx.householdId,
      addedBy: ctx.user.id,
      createdAt: new Date(),
    });
    return Response.json({ id }, { status: 201 });
  } catch (e) {
    return apiError(e);
  }
}
