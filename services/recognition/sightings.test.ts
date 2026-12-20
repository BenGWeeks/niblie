import { test, expect } from "bun:test";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { replayFrames, nextReplay } from "./replays";
import { checkFrames, videoBatch, streamOrSnapshots } from "./sightings";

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

test("camera replays require a new event and use only silent sampled video frames", async () => {
  const event = { key: "a".repeat(32), at: Date.now() };
  const watch = { deviceId: "id", recorded: true, event };
  expect(nextReplay(watch)).toEqual(event);
  expect(nextReplay({ ...watch, recorded: false })).toBeUndefined();
  expect(nextReplay(watch, event.key)).toBeUndefined();
  expect(nextReplay({ ...watch, event: undefined })).toBeUndefined();
  await expect(replayFrames(new Response("not video"))).rejects.toThrow(
    "Camera event unavailable.",
  );
  const mpjpeg = Bun.spawnSync([
    "ffmpeg",
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "testsrc2=s=320x180:r=15:d=3",
    "-an",
    "-c:v",
    "mjpeg",
    "-f",
    "mpjpeg",
    "pipe:1",
  ]).stdout;
  const frames = await replayFrames(
    new Response(new Uint8Array(mpjpeg), {
      headers: { "Content-Type": "multipart/x-mixed-replace; boundary=ffmpeg" },
    }),
  );
  expect(frames).toHaveLength(3);
  expect(frames[0].equals(frames[2])).toBe(false);
});
test("a camera signal saves motion missed by visual comparison, only with consent", async () => {
  const dir = await mkdtemp(join(tmpdir(), "niblie-trigger-"));
  const start = new Date(),
    end = new Date(+start + 10000);
  const frames = Array(10).fill(colourFrame("blue"));
  const saved = [] as { cameraEvents?: string[]; source: string }[];
  let allow = true;
  const request = async (url: string, options?: RequestInit) => {
    if (url.endsWith("sightings"))
      return Response.json({
        saved: true,
        motion: allow ? { threshold: 0.012, minimumFrames: 2 } : undefined,
        signal: { at: +start + 3000, kinds: ["person", "vehicle"] },
      });
    saved.push(JSON.parse(options?.body as string));
    return Response.json({ id: "test" });
  };
  try {
    await checkFrames(
      "test",
      start,
      frames,
      request,
      async () => [],
      dir,
      false,
      end,
    );
    allow = false;
    await checkFrames(
      "test",
      start,
      frames,
      request,
      async () => [],
      dir,
      true,
      end,
    );
    expect(saved).toHaveLength(0);
    allow = true;
    await checkFrames(
      "test",
      start,
      frames,
      request,
      async () => [],
      dir,
      true,
      end,
    );
    expect(saved).toMatchObject([
      { source: "motion-camera", cameraEvents: ["person", "vehicle"] },
    ]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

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

test("busy detection cannot block opted-in motion and an ambiguous write leaves a recovery marker", async () => {
  const dir = await mkdtemp(join(tmpdir(), "niblie-motion-recovery-"));
  try {
    const a = colourFrame("black"),
      b = colourFrame("white");
    const run = (status: number) =>
      checkFrames(
        "test",
        new Date(),
        [a, a, b, b, a, a, b, b, a, a],
        async (path, init) => {
          if (path === "/api/bridge/sightings")
            return Response.json({
              saved: true,
              motion: { threshold: 0.01, minimumFrames: 2 },
            });
          expect(JSON.parse(init?.body as string).source).toBe("motion-camera");
          if (!status) throw Error("Connection lost");
          return new Response(null, { status });
        },
        async () => {
          throw Error("Busy");
        },
        dir,
        true,
      );
    await run(201);
    expect((await readdir(dir)).length).toBe(2);
    await expect(run(0)).rejects.toThrow("Connection lost");
    await expect(run(503)).rejects.toThrow("no longer accepting");
    const names = await readdir(dir);
    expect(names.filter((n) => n.endsWith(".pending"))).toHaveLength(2);
    for (const marker of names.filter((n) => n.endsWith(".pending"))) {
      const id = marker.slice(".niblie-".length, -".pending".length);
      expect(names).toContain(id + ".jpg");
      expect(names).toContain(id + ".mp4");
    }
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

function testMovie() {
  const video = Bun.spawnSync([
    "ffmpeg",
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "testsrc2=s=320x180:r=10:d=8",
    "-f",
    "lavfi",
    "-i",
    "sine=d=8",
    "-c:v",
    "libx264",
    "-threads",
    "1",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-movflags",
    "empty_moov+frag_keyframe+default_base_moof",
    "-f",
    "mp4",
    "pipe:1",
  ]);
  expect(video.exitCode).toBe(0);
  return (start: number) =>
    new Response(new Uint8Array(video.stdout), {
      headers: {
        "content-type": "video/mp4",
        "X-Niblie-Motion": "1",
        "X-Niblie-Start": String(start),
        "X-Niblie-Duration": "8000",
      },
    });
}
test("a full snapshot batch during warm-up does not displace the first eligible video", async () => {
  const movie = testMovie();
  const start = Date.now();
  let count = 0;
  const ready = Promise.withResolvers<Response>();
  const request = async (path: string) => {
    if (path.includes("video=1")) return ready.promise;
    if (++count === 11) ready.resolve(movie(start + 3000));
    return new Response("image", { headers: { "Content-Type": "image/jpeg" } });
  };
  const batches = await streamOrSnapshots("demo", start, request, () => true);
  expect(count).toBeGreaterThan(10);
  expect(batches).toHaveLength(1);
  expect(batches?.[0].movie).toBeDefined();
  expect(batches?.[0].frames).toHaveLength(8);
}, 25000);

test("motion saves all 80 camera frames, discards audio and respects opt-outs", async () => {
  const movie = testMovie();
  const dir = await mkdtemp(join(tmpdir(), "niblie-hls-"));
  const start = Date.now() - 8000;
  const next = async () => movie(start);
  const saved: {
    filename: string;
    durationSeconds: number;
    cameraEvents: string[];
  }[] = [];
  try {
    expect(
      await videoBatch(
        "demo",
        start,
        async () => new Response(null, { status: 204 }),
      ),
    ).toBeUndefined();
    await expect(videoBatch("demo", start + 1, next)).rejects.toThrow(
      "Invalid live camera segment.",
    );
    await expect(
      videoBatch("demo", start, async () => new Response("broken")),
    ).rejects.toThrow("Invalid live camera segment.");
    const batch = await videoBatch("demo", start, next);
    if (!batch) throw Error("Missing segment.");
    expect(batch.frames).toHaveLength(8);
    expect(batch.motionAllowed).toBe(true);
    expect(+batch.endedAt - +batch.startedAt).toBe(8000);
    let allowed = false;
    const run = () =>
      checkFrames(
        "demo",
        batch.startedAt,
        batch.frames,
        async (url, options) => {
          if (url.endsWith("sightings"))
            return Response.json({
              saved: true,
              motion: allowed
                ? { threshold: 0.01, minimumFrames: 2 }
                : undefined,
              signal: { at: start + 1000, kinds: ["vehicle"] },
            });
          saved.push(JSON.parse(options?.body as string));
          return Response.json({ id: "test" });
        },
        async () => [],
        dir,
        batch.motionAllowed,
        batch.endedAt,
        undefined,
        batch.movie,
      );
    await run();
    expect(saved).toHaveLength(0);
    expect(await readdir(dir)).toHaveLength(0);
    allowed = true;
    await run();
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      durationSeconds: 8,
      cameraEvents: ["vehicle"],
    });
    const file = join(dir, saved[0].filename);
    const probe = Bun.spawnSync([
      "ffprobe",
      "-v",
      "error",
      "-count_frames",
      "-show_entries",
      "stream=codec_type,nb_read_frames",
      "-of",
      "json",
      file,
    ]);
    expect(JSON.parse(probe.stdout.toString()).streams).toEqual([
      { codec_type: "video", nb_read_frames: "80" },
    ]);
    const hashes = Bun.spawnSync([
      "ffmpeg",
      "-v",
      "error",
      "-i",
      file,
      "-f",
      "framemd5",
      "pipe:1",
    ])
      .stdout.toString()
      .trim()
      .split("\n")
      .filter((l) => !l.startsWith("#"))
      .map((l) => l.split(",").at(-1));
    expect(new Set(hashes).size).toBe(80);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}, 15000);

test("snapshot capture continues during a stalled stream and cancels on opt-out", async () => {
  let enabled = true;
  let pending: AbortSignal | null | undefined;
  let snapshots = 0;
  const request = async (path: string, init?: RequestInit) => {
    if (path.includes("video=1")) {
      pending = init?.signal;
      return new Promise<Response>((_resolve, reject) =>
        pending?.addEventListener("abort", () => reject(Error("stopped"))),
      );
    }
    snapshots++;
    enabled = false;
    return new Response("image", { headers: { "Content-Type": "image/jpeg" } });
  };
  expect(
    await streamOrSnapshots("demo", Date.now(), request, () => enabled),
  ).toBeUndefined();
  expect(snapshots).toBe(1);
  expect(pending?.aborted).toBe(true);
  expect(
    await streamOrSnapshots("demo", Date.now(), request, () => enabled),
  ).toBeUndefined();
  expect(snapshots).toBe(1);
});
