import { test, expect } from "bun:test";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkFrames } from "./sightings";

test("sightings only store detected animals with current permission and produce playable media", async () => {
  const dir = await mkdtemp(join(tmpdir(), "niblie-sightings-"));
  try {
    const jpeg = Bun.spawnSync([
      "ffmpeg",
      "-v",
      "error",
      "-f",
      "lavfi",
      "-i",
      "color=green:s=320x180",
      "-frames:v",
      "1",
      "-f",
      "image2pipe",
      "-c:v",
      "mjpeg",
      "pipe:1",
    ]).stdout;
    expect(jpeg.length).toBeGreaterThan(50);
    const frames = Array(10).fill(jpeg),
      found = async () =>
        frames.map(() => [
          { species: "cat", box: [], detectionScore: 1, embedding: [] },
        ]);
    const paths: string[] = [];
    const ok = async (path: string) => {
      paths.push(path);
      return new Response(null, { status: 200 });
    };
    await checkFrames(
      "test",
      new Date(),
      frames,
      ok,
      async () => frames.map(() => []),
      dir,
    );
    await checkFrames(
      "test",
      new Date(),
      frames,
      async () => new Response(null, { status: 404 }),
      found,
      dir,
    );
    expect(await readdir(dir)).toEqual([]);
    await checkFrames("test", new Date(), frames, ok, found, dir);
    expect(paths).toEqual([
      "/api/bridge/sightings",
      "/api/bridge/sightings",
      "/api/bridge/recordings",
    ]);
    const files = await readdir(dir);
    expect(files.length).toBe(2);
    const video = join(
      dir,
      files.find((n) => n.endsWith(".mp4"))!,
    );
    const info = Bun.spawnSync([
      "ffprobe",
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "json",
      video,
    ]);
    expect(
      Number(JSON.parse(info.stdout.toString()).format.duration),
    ).toBeCloseTo(10, 1);
  } finally {
    await rm(dir, { force: true, recursive: true });
  }
});
