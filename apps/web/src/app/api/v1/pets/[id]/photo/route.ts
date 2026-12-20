import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { and, eq } from "drizzle-orm";
import sharp from "sharp";
import {
  apiError,
  household,
  HttpError,
  requireEditor,
  sameOrigin,
} from "@/lib/access";
import { db } from "@/lib/db";
import { pets } from "@/lib/schema";
const dir = () =>
  resolve(
    /* turbopackIgnore: true */ process.env.PET_PHOTOS_DIR ??
      "./data/pet-photos",
  );
async function find(request: Request, id: string) {
  const ctx = await household(request.headers);
  const [pet] = await db
    .select()
    .from(pets)
    .where(and(eq(pets.id, id), eq(pets.householdId, ctx.householdId)));
  if (!pet) throw new HttpError(404, "Animal not found.");
  return { pet, ctx };
}
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { pet } = await find(request, (await params).id);
    if (!pet.photoFilename || !/^[a-f0-9-]{36}\.webp$/.test(pet.photoFilename))
      throw new HttpError(404, "Photo not found.");
    const bytes = await readFile(
      /* turbopackIgnore: true */ resolve(dir(), pet.photoFilename),
    ).catch(() => null);
    if (!bytes) throw new HttpError(404, "Photo not found.");
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "image/webp",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return apiError(error);
  }
}
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    sameOrigin(request);
    const { pet, ctx } = await find(request, (await params).id);
    requireEditor(ctx.role);
    if (Number(request.headers.get("content-length")) > 17 * 1024 * 1024)
      throw new HttpError(413, "Choose a photo smaller than 16 MB.");
    const form = await request.formData();
    const file = form.get("photo");
    if (!(file instanceof File) || !file.size || file.size > 16 * 1024 * 1024)
      throw new HttpError(400, "Choose a photo smaller than 16 MB.");
    const bytes = await sharp(Buffer.from(await file.arrayBuffer()), {
      limitInputPixels: 40000000,
    })
      .rotate()
      .resize(640, 640, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 86 })
      .toBuffer()
      .catch(() => null);
    if (!bytes) throw new HttpError(400, "Choose a readable image file.");
    const filename = randomUUID() + ".webp";
    await mkdir(dir(), { recursive: true });
    await writeFile(
      /* turbopackIgnore: true */ resolve(dir(), filename),
      bytes,
      { mode: 0o600 },
    );
    await db
      .update(pets)
      .set({ photoFilename: filename })
      .where(eq(pets.id, pet.id));
    if (pet.photoFilename && /^[a-f0-9-]{36}\.webp$/.test(pet.photoFilename))
      await rm(/* turbopackIgnore: true */ resolve(dir(), pet.photoFilename), {
        force: true,
      });
    return Response.json({ saved: true });
  } catch (error) {
    return apiError(error);
  }
}
