import { reviewImage } from "../../apps/web/src/lib/review-image";
import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cropAnimal, sampleFrames } from "./frames";

test("a second pass samples the gaps in the first set of twelve frames", async () => {
  const recordings = await mkdtemp(join(tmpdir(), "niblie-frame-test-"));
  const original = process.env.RECORDINGS_DIR;
  const filename = `${crypto.randomUUID()}.mp4`;
  try {
    const video = Bun.spawnSync([
      "ffmpeg",
      "-v",
      "error",
      "-f",
      "lavfi",
      "-i",
      "testsrc2=size=160x90:duration=12:rate=10",
      "-c:v",
      "mpeg4",
      "-threads",
      "1",
      join(recordings, filename),
    ]);
    expect(video.exitCode).toBe(0);
    process.env.RECORDINGS_DIR = recordings;
    const middle = await sampleFrames(filename, 12, 12);
    const start = await sampleFrames(filename, 12, 12, "start");
    const detail = await sampleFrames(filename, 12, 12, "detail");
    for (const frame of [0, 6, 11]) {
      const replay = await reviewImage(
        join(recordings, filename),
        12,
        { phase: "detail", frame, box: [0, 0, 50, 50], detectionScore: 0.8 },
        false,
      );
      expect(replay?.equals(Buffer.from(detail[frame], "base64"))).toBeTrue();
    }
    expect(new Set(detail).size).toBe(12);
    expect(detail).toEqual(await sampleFrames(filename, 12, 12, "detail"));
    expect(middle).toHaveLength(12);
    expect(start).toHaveLength(12);
    expect(new Set([...middle, ...start]).size).toBe(24);
  } finally {
    if (original === undefined) delete process.env.RECORDINGS_DIR;
    else process.env.RECORDINGS_DIR = original;
    await rm(recordings, { recursive: true, force: true });
  }
}, 15000);

test("verifier receives a bounded crop of the winning detection near the image edge", async () => {
  const synthetic = Bun.spawnSync([
    "ffmpeg",
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "color=blue:s=320x180",
    "-frames:v",
    "1",
    "-f",
    "image2pipe",
    "-c:v",
    "mjpeg",
    "pipe:1",
  ]).stdout.toString("base64");
  const crop = await cropAnimal(synthetic, [260, 120, 320, 180]);
  const result = Bun.spawnSync(
    [
      "ffprobe",
      "-v",
      "error",
      "-show_entries",
      "stream=width,height",
      "-of",
      "csv=p=0",
      "pipe:0",
    ],
    { stdin: Buffer.from(crop, "base64") },
  );
  expect(result.stdout.toString().trim()).toBe("66,66");
  await expect(cropAnimal(synthetic, [0, 0, NaN, 40])).rejects.toThrow(
    "Invalid crop",
  );
  await expect(cropAnimal(synthetic, [30, 0, 25, 40])).rejects.toThrow(
    "Empty crop",
  );
});
