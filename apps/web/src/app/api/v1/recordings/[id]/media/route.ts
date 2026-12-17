import { open } from "node:fs/promises";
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
    const file = await open(
      /* turbopackIgnore: true */ resolve(
        process.env.RECORDINGS_DIR ?? "./data/recordings",
        recording.filename,
      ),
    ).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT")
        throw new HttpError(404, "Recording file not found.");
      throw error;
    });
    try {
      const { size } = await file.stat();
      if (!size) {
        await file.close();
        throw new HttpError(404, "Recording file is empty.");
      }
      async function invalidRange() {
        await file.close();
        return new Response(null, {
          status: 416,
          headers: {
            "Content-Range": `bytes */${size}`,
            "Cache-Control": "private, no-store",
          },
        });
      }
      const range = request.headers.get("range");
      let start = 0,
        end = size - 1;
      if (range) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(range);
        if (!match || (!match[1] && !match[2])) return await invalidRange();
        if (!match[1]) start = Math.max(0, size - Number(match[2]));
        else {
          start = Number(match[1]);
          end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
        }
        if (
          !Number.isSafeInteger(start) ||
          !Number.isSafeInteger(end) ||
          start > end ||
          start >= size
        )
          return await invalidRange();
      }
      const stream = file.createReadStream({ start, end, autoClose: true });
      const { Readable } = await import("node:stream");
      const body = Readable.toWeb(
        stream,
      ) as unknown as ReadableStream<Uint8Array>;
      return new Response(body, {
        status: range ? 206 : 200,
        headers: {
          "Content-Type": "video/mp4",
          "Content-Length": String(end - start + 1),
          "Accept-Ranges": "bytes",
          "Cache-Control": "private, no-store",
          ...(range
            ? { "Content-Range": `bytes ${start}-${end}/${size}` }
            : {}),
        },
      });
    } catch (e) {
      await file.close();
      throw e;
    }
  } catch (e) {
    return apiError(e);
  }
}
