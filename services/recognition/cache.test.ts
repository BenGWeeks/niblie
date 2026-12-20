import { test, expect } from "bun:test";
import { mkdtemp, rm, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gallery } from "./client";
import { modelVersion, type Reference } from "./matching";
async function withGallery(run: (callCount: () => number) => Promise<void>) {
  const previous = {
    url: process.env.RECOGNITION_URL,
    token: process.env.RECOGNITION_TOKEN,
    cache: process.env.RECOGNITION_CACHE_DIR,
  };
  const dir = await mkdtemp(join(tmpdir(), "niblie-cache-test-"));
  let calls = 0;
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: async (request) => {
      calls++;
      const body = (await request.json()) as { images: string[] };
      return Response.json({
        model: modelVersion,
        frames: body.images.map(() => [
          {
            species: "cat",
            box: [0, 0, 100, 100],
            detectionScore: 0.95,
            embedding: Array.from({ length: 512 }, (_, i) => (i === 0 ? 1 : 0)),
          },
        ]),
      });
    },
  });
  process.env.RECOGNITION_URL = `http://127.0.0.1:${server.port}`;
  process.env.RECOGNITION_TOKEN = crypto.randomUUID() + crypto.randomUUID();
  process.env.RECOGNITION_CACHE_DIR = dir;
  try {
    await run(() => calls);
  } finally {
    server.stop(true);
    await rm(dir, { recursive: true, force: true });
    for (const [key, value] of Object.entries({
      RECOGNITION_URL: previous.url,
      RECOGNITION_TOKEN: previous.token,
      RECOGNITION_CACHE_DIR: previous.cache,
    })) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test("gallery correction relabels the reference cache and revoked approvals remove examples", () =>
  withGallery(async (callCount) => {
    const ref: Reference = {
        id: crypto.randomUUID(),
        petId: crypto.randomUUID(),
        species: "Cat",
        source: "gallery",
        version: "same-image",
      },
      device = crypto.randomUUID(),
      fetchImage = async () => [new Uint8Array([1, 2, 3])];
    expect((await gallery(device, [ref], fetchImage))[0].petId).toBe(ref.petId);
    const corrected = { ...ref, petId: crypto.randomUUID() };
    const next = await gallery(device, [corrected], fetchImage);
    expect(next).toHaveLength(1);
    expect(next[0].petId).toBe(corrected.petId);
    expect(callCount()).toBe(2);
    expect(
      await gallery(device, [{ ...corrected, species: "Horse" }], fetchImage),
    ).toEqual([]);
    expect((await gallery(device, [corrected], fetchImage))[0].petId).toBe(
      corrected.petId,
    );
    expect(callCount()).toBe(4);
    expect(await gallery(device, [], fetchImage)).toEqual([]);
  }));

test("after a temporary failure only unfinished references need encoding", () =>
  withGallery(async (callCount) => {
    const first: Reference = {
      id: "first",
      petId: "pet",
      species: "Cat",
      source: "gallery",
      version: "same-image",
    };
    const refs = [first, { ...first, id: "second" }],
      device = crypto.randomUUID();
    const fetched: string[] = [];
    let fail = true;
    const load = async (entry: Reference) => {
      fetched.push(entry.id);
      if (entry.id === "second" && fail)
        throw Error("Temporary reference failure");
      return [new Uint8Array([1, 2, 3])];
    };
    await expect(gallery(device, refs, load)).rejects.toThrow("Temporary");
    fail = false;
    const complete = await gallery(device, refs, load);
    expect(fetched).toEqual(["first", "second", "second"]);
    expect(callCount()).toBe(2);
    expect(complete.map((e) => e.id)).toEqual(["first", "second"]);
    expect(complete[0].box).toEqual([0, 0, 100, 100]);
  }));

test("unavailable reference retrieval is retried rather than cached as complete", async () => {
  const previous = process.env.RECOGNITION_CACHE_DIR,
    dir = await mkdtemp(join(tmpdir(), "niblie-cache-retry-"));
  process.env.RECOGNITION_CACHE_DIR = dir;
  try {
    const ref: Reference = {
      id: crypto.randomUUID(),
      petId: crypto.randomUUID(),
      species: "Cat",
      source: "gallery",
      version: "same-image",
    };
    let attempts = 0;
    const load = async () => {
      attempts++;
      throw Error("Temporary reference failure");
    };
    const device = crypto.randomUUID();
    await expect(gallery(device, [ref], load)).rejects.toThrow("Temporary");
    await expect(gallery(device, [ref], load)).rejects.toThrow("Temporary");
    expect(attempts).toBe(2);
  } finally {
    await rm(dir, { recursive: true, force: true });
    if (previous === undefined) delete process.env.RECOGNITION_CACHE_DIR;
    else process.env.RECOGNITION_CACHE_DIR = previous;
  }
});

test("goat checks revisit legacy skipped photos, isolate cache updates and retry failed verification", () =>
  withGallery(async (callCount) => {
    const device = crypto.randomUUID();
    const file = join(process.env.RECOGNITION_CACHE_DIR!, device + ".json");
    const cat: Reference = {
      id: "cat",
      petId: "first",
      species: "Cat",
      source: "gallery",
      version: "image",
    };
    const goat: Reference = {
      ...cat,
      id: "goat",
      petId: "second",
      species: "Goat",
    };
    const image = Buffer.concat([
      Buffer.from("P6\n120 120\n255\n"),
      Buffer.alloc(120 * 120 * 3, 100),
    ]);
    const photo = async () => [image];
    const prior = process.env.LOCAL_VISION_URL;
    const priorModel = process.env.LOCAL_VISION_MODEL;
    let requests = 0;
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch() {
        requests++;
        if (requests === 1) return new Response("", { status: 500 });
        return Response.json({
          message: {
            content: JSON.stringify({
              species: requests === 2 ? "goat" : "cat",
            }),
          },
        });
      },
    });
    try {
      process.env.LOCAL_VISION_URL = "http://127.0.0.1:" + server.port;
      process.env.LOCAL_VISION_MODEL = "test-a";
      await gallery(device, [cat], photo);
      const legacy = JSON.parse(await readFile(file, "utf8"));
      delete legacy.goatCheck;
      legacy.skipped.push("goat:second:Goat:gallery:image");
      await writeFile(file, JSON.stringify(legacy));
      await expect(gallery(device, [cat, goat], photo)).rejects.toThrow(
        "species verifier unavailable",
      );
      expect(callCount()).toBe(2);
      const next = await gallery(device, [cat, goat], photo);
      expect(next.map((e) => e.detectedSpecies)).toEqual(["cat", "goat"]);
      expect(callCount()).toBe(3);
      expect(await gallery(device, [cat, goat], photo)).toEqual(next);
      expect(requests).toBe(2);
      process.env.LOCAL_VISION_MODEL = "test-b";
      expect(
        (await gallery(device, [cat, goat], photo)).map((e) => e.petId),
      ).toEqual(["first"]);
      expect(callCount()).toBe(4);
      expect(requests).toBe(3);
      expect(await gallery(device, [], photo)).toEqual([]);
      expect((await readFile(file, "utf8")).includes("second")).toBe(false);
    } finally {
      server.stop(true);
      if (prior === undefined) delete process.env.LOCAL_VISION_URL;
      else process.env.LOCAL_VISION_URL = prior;
      if (priorModel === undefined) delete process.env.LOCAL_VISION_MODEL;
      else process.env.LOCAL_VISION_MODEL = priorModel;
    }
  }));

test("stopping preserves complete references even after the interrupted item in the list", () =>
  withGallery(async (calls) => {
    const ref: Reference = {
      id: "a",
      petId: "cat",
      species: "Cat",
      source: "gallery",
      version: "1",
    };
    const refs = [ref, { ...ref, id: "b" }, { ...ref, id: "c" }];
    const load = async () => [new Uint8Array([1, 2, 3])];
    const device = crypto.randomUUID();
    await gallery(device, [refs[2]], load);
    let stop = false;
    const visited: string[] = [];
    await expect(
      gallery(
        device,
        refs,
        async (entry) => {
          visited.push(entry.id);
          if (entry.id === "b") stop = true;
          return load();
        },
        () => stop,
      ),
    ).rejects.toThrow("worker stopping");
    expect(calls()).toBe(2);
    const all = await gallery(device, refs, async (entry) => {
      visited.push(entry.id);
      return load();
    });
    expect(visited).toEqual(["a", "b", "b"]);
    expect(all.map((e) => e.id)).toEqual(["a", "b", "c"]);
    expect(calls()).toBe(3);
  }));
