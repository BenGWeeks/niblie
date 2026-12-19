import { eq } from "drizzle-orm";
import { z } from "zod";
import { apiError, HttpError, identity, sameOrigin } from "@/lib/access";
import { db } from "@/lib/db";
import { user, userPreferences } from "@/lib/schema";
import { nostrProfile } from "@/lib/nostr-profile";

const updateProfile = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    nostrNpub: z
      .string()
      .regex(/^npub1[023456789acdefghjklmnpqrstuvwxyz]{58}$/)
      .optional(),
    useNostrImage: z.boolean().optional(),
    unlinkNostr: z.boolean().optional(),
    removeImage: z.boolean().optional(),
  })
  .strict()
  .refine(
    (data) =>
      !(data.unlinkNostr && data.nostrNpub) &&
      !(data.useNostrImage && (!data.nostrNpub || data.removeImage)) &&
      !!(data.name || data.nostrNpub || data.unlinkNostr || data.removeImage),
  );

export async function GET(request: Request) {
  try {
    const ctx = await identity(request.headers);
    const [person] = await db
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        image: user.image,
      })
      .from(user)
      .where(eq(user.id, ctx.user.id));
    const [preferences] = await db
      .select({ nostrUrl: userPreferences.nostrUrl })
      .from(userPreferences)
      .where(eq(userPreferences.userId, ctx.user.id));
    return Response.json(
      { ...person, nostrUrl: preferences?.nostrUrl ?? null },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return apiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    sameOrigin(request);
    const ctx = await identity(request.headers);
    const data = updateProfile.parse(await request.json());
    const resolved = data.nostrNpub
      ? await nostrProfile(data.nostrNpub).catch(() => {
          throw new HttpError(
            400,
            "Could not verify that Nostr profile. Check the public identifier and try again.",
          );
        })
      : undefined;
    if (data.useNostrImage && !resolved?.image)
      throw new HttpError(
        400,
        "This profile has no usable photo. Save without importing the photo.",
      );

    // Clearing the public link and clearing the avatar are independent, explicit
    // operations. An ordinary name edit must never change either one.
    await db.transaction(async (tx) => {
      await tx
        .update(user)
        .set({
          ...(data.name ? { name: data.name } : {}),
          ...(data.removeImage
            ? { image: null }
            : data.useNostrImage
              ? { image: resolved?.image }
              : {}),
          updatedAt: new Date(),
        })
        .where(eq(user.id, ctx.user.id));
      if (resolved || data.unlinkNostr) {
        const nostrUrl = resolved?.url ?? null;
        await tx
          .insert(userPreferences)
          .values({ userId: ctx.user.id, nostrUrl })
          .onConflictDoUpdate({
            target: userPreferences.userId,
            set: { nostrUrl },
          });
      }
    });
    return Response.json({ saved: true });
  } catch (error) {
    return apiError(error);
  }
}
