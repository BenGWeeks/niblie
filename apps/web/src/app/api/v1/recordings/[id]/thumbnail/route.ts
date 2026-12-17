import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { and, eq } from "drizzle-orm";
import { apiError, household, HttpError } from "@/lib/access";
import { db } from "@/lib/db";
import { recordings } from "@/lib/schema";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { householdId } = await household(request.headers);
    const { id } = await params;
    const [recording] = await db
      .select()
      .from(recordings)
      .where(
        and(eq(recordings.id, id), eq(recordings.householdId, householdId)),
      );
    if (!recording || !/^[a-zA-Z0-9_-]+\.mp4$/.test(recording.filename))
      throw new HttpError(404, "Recording not found.");
    const data = await readFile(
      /* turbopackIgnore: true */ resolve(
        process.env.RECORDINGS_DIR ?? "./data/recordings",
        recording.filename.replace(/\.mp4$/, ".jpg"),
      ),
    ).catch(() => null);
    if (!data) throw new HttpError(404, "Thumbnail is not ready.");
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return apiError(error);
  }
}
