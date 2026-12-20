import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { openLiveBuffer } from "./hls-buffer";

// Feed a known pattern into the same muxer used for cameras. A valid playlist
// alone would miss the case where players cannot decode the individual chunks.
test("a moving live window contains independently decodable video", async () => {
  const sample = spawnSync("ffmpeg", [
    "-loglevel",
    "error",
    "-f",
    "lavfi",
    "-i",
    "testsrc2=size=160x90:rate=10:duration=12",
    "-c:v",
    "libx264",
    "-threads",
    "1",
    "-preset",
    "ultrafast",
    "-g",
    "10",
    "-sc_threshold",
    "0",
    "-f",
    "mpegts",
    "pipe:1",
  ]);
  expect(sample.status).toBe(0);
  let closed = false;
  const buffer = await openLiveBuffer("test-camera", async (_, signal) => {
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(sample.stdout);
        // Keep the source live until the final viewer disconnects.
        signal.addEventListener("abort", () => {
          closed = true;
          controller.close();
        });
      },
    });
    return new Response(stream, { headers: { "Content-Type": "video/mp2t" } });
  });
  try {
    const list = await buffer.playlist(AbortSignal.timeout(8000));
    expect(list).toContain("#EXT-X-INDEPENDENT-SEGMENTS");
    const segments = [...list.matchAll(/^(\d+)\.ts$/gm)].map((m) => m[1]);
    expect(segments.length).toBeGreaterThanOrEqual(2);
    expect(segments.length).toBeLessThanOrEqual(6);
    for (const n of segments.slice(-2)) {
      const bytes = await buffer.segment(n);
      const probe = spawnSync(
        "ffprobe",
        [
          "-loglevel",
          "error",
          "-select_streams",
          "v:0",
          "-count_frames",
          "-show_entries",
          "stream=codec_name,nb_read_frames",
          "-of",
          "csv=p=0",
          "-i",
          "pipe:0",
        ],
        { input: bytes },
      );
      expect(probe.status).toBe(0);
      expect(probe.stderr.toString()).toBe("");
      expect(probe.stdout.toString().trim().split("\n")[0]).toBe("h264,10");
    }
    await expect(buffer.segment("../0")).rejects.toMatchObject({ status: 503 });
  } finally {
    buffer.close();
  }
  expect(closed).toBe(true);
  expect(buffer.closed).toBe(true);
  await expect(buffer.segment("1")).rejects.toMatchObject({ status: 503 });
}, 12000);
