import { test, expect } from "bun:test";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkFrames } from "./sightings";

function colourFrame(colour: string) {
  const jpeg = Bun.spawnSync([
    "ffmpeg",
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "color=" + colour + ":s=320x180",
    "-frames:v",
    "1",
    "-f",
    "image2pipe",
    "-c:v",
    "mjpeg",
    "pipe:1",
  ]).stdout;
  expect(jpeg.length).toBeGreaterThan(50);
  return jpeg;
}

test("sightings only store detected animals with current permission and produce playable media", async () => {
  const dir = await mkdtemp(join(tmpdir(), "niblie-sightings-"));
  try {
    const jpeg = colourFrame("green");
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

test("motion requires two opt-ins and enough distinct changes, using a moving frame as cover", async () => {
  const dir = await mkdtemp(join(tmpdir(), "niblie-motion-"));
  try {
    const a = colourFrame("black"),
      b = colourFrame("white"),
      c = colourFrame("gray");
    const frames = [a, a, a, b, b, b, c, c, c, c];
    let motion: { threshold: number; minimumFrames: number } | undefined;
    const saved: {
      filename: string;
      source: string;
      homeAssistantSighting: boolean;
    }[] = [];
    const request = async (path: string, init?: RequestInit) => {
      if (path === "/api/bridge/sightings")
        return Response.json({ saved: true, motion });
      saved.push(JSON.parse(init?.body as string));
      return Response.json({ id: "fixture" }, { status: 201 });
    };
    const run = (sample: Buffer[], during = true, animal = false) =>
      checkFrames(
        "test",
        new Date(),
        sample,
        request,
        async () =>
          sample.map((_, i) =>
            animal && i === 7
              ? [{ species: "cat", box: [], detectionScore: 1, embedding: [] }]
              : [],
          ),
        dir,
        during,
      );
    await run(frames); // Older server or animal-only mode.
    motion = { threshold: 0.025, minimumFrames: 3 };
    await run(frames); // Two distinct changes are below the low-sensitivity minimum.
    motion = { threshold: 0.008, minimumFrames: 2 };
    await run(frames, false); // Enabling mid-batch cannot save earlier snapshots.
    await run(Array(10).fill(a)); // No motion.
    await run([a, a, a, a, a, b, b, b, b, b]); // One change alone.
    expect(saved).toHaveLength(0);
    expect(await readdir(dir)).toEqual([]);
    await run(frames);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      source: "motion-camera",
      homeAssistantSighting: true,
    });
    const cover = async (n: number) =>
      readFile(join(dir, saved[n].filename.replace(/\.mp4$/, ".jpg")));
    expect((await cover(0)).equals(b)).toBe(true);
    await run(frames, true, true);
    expect(saved[1].source).toBe("animal-camera");
    expect((await cover(1)).equals(c)).toBe(true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("revoking capture after detection or before registration leaves no media", async () => {
  const dir = await mkdtemp(join(tmpdir(), "niblie-revoked-"));
  try {
    const a = colourFrame("black"),
      b = colourFrame("white");
    const frames = [a, a, b, b, b, a, a, a, a, a];
    let registered = 0;
    const run = (disabled: boolean) =>
      checkFrames(
        "test",
        new Date(),
        frames,
        async (path) => {
          if (path === "/api/bridge/sightings")
            return disabled
              ? new Response(null, { status: 404 })
              : Response.json({
                  saved: true,
                  motion: { threshold: 0.008, minimumFrames: 2 },
                });
          registered++;
          return new Response(null, { status: 409 });
        },
        async () => frames.map(() => []),
        dir,
        true,
      );
    await run(true);
    expect(registered).toBe(0);
    await expect(run(false)).rejects.toThrow("no longer accepting");
    expect(registered).toBe(1);
    expect(await readdir(dir)).toEqual([]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
