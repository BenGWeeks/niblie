import { inferenceRequest } from "./retry";
import { cropAnimal } from "./frames";
import { classifyAnimalCrop } from "./verify";
import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { resolve } from "node:path";
import {
  type Detection,
  type Example,
  type Reference,
  compatible,
  goatCheckVersion,
  possibleGoat,
  modelVersion,
  coherentReferences,
} from "./matching";
import { isGoat } from "../../apps/web/src/lib/animal-species";
function endpoint() {
  const url = new URL(process.env.RECOGNITION_URL ?? "http://127.0.0.1:11436");
  if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname))
    throw Error("Recognition must use loopback or a private SSH tunnel.");
  return url;
}
// The local detector accepts just one request at a time. Serialise callers
// here, where each camera already bounds its in-memory batches.
let detectorReady = Promise.resolve();
export async function encode(images: string[], detectionThreshold = 0.6) {
  const job = detectorReady.then(() => encodeBatch(images, detectionThreshold));
  detectorReady = job.then(
    () => {},
    () => {},
  );
  return job;
}
async function encodeBatch(
  images: string[],
  detectionThreshold = 0.6,
): Promise<Detection[][]> {
  const token = process.env.RECOGNITION_TOKEN;
  if (!token || token.length < 32)
    throw Error("Recognition is not configured.");
  const response = await inferenceRequest(
    new URL("/encode", endpoint()),
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ images, detectionThreshold }),
    },
    180000,
  );
  if (!response.ok) throw Error(`Local recognition status ${response.status}`);
  const data = (await response.json()) as {
    model: string;
    frames: Detection[][];
  };
  if (
    data.model !== modelVersion ||
    !Array.isArray(data.frames) ||
    data.frames.length !== images.length ||
    data.frames.some(
      (f) =>
        !Array.isArray(f) ||
        f.some(
          (d) =>
            !Array.isArray(d.box) ||
            d.box.length !== 4 ||
            !d.box.every(Number.isFinite) ||
            d.box[2] <= d.box[0] ||
            d.box[3] <= d.box[1] ||
            typeof d.species !== "string" ||
            !Array.isArray(d.embedding) ||
            d.embedding.length !== 512 ||
            !d.embedding.every(Number.isFinite),
        ),
    )
  )
    throw Error("Invalid recognition features.");
  return data.frames;
}
export async function gallery(
  deviceId: string,
  entries: Reference[],
  fetchImage: (entry: Reference) => Promise<Uint8Array[]>,
) {
  const dir = resolve(
      process.env.RECOGNITION_CACHE_DIR ?? ".bridge/recognition",
    ),
    path = resolve(dir, deviceId + ".json");
  await mkdir(dir, { recursive: true });
  let cached: {
    model: string;
    format?: number;
    goatCheck?: string;
    examples: Example[];
    skipped: string[];
  } = { model: modelVersion, examples: [], skipped: [] };
  try {
    const old = JSON.parse(await readFile(path, "utf8"));
    if (old.model === modelVersion && old.format === 2) cached = old;
  } catch {}
  const goatCheck =
    goatCheckVersion + ":" + (process.env.LOCAL_VISION_MODEL ?? "qwen3.5:4b");
  const examples: Example[] = [],
    skipped: string[] = [];
  // Only successful independent entries can be reused. Checkpoint partial
  // progress on a failed read, but never match against a partial library.
  let failed = false,
    failure: unknown;

  for (const entry of entries) {
    const goat = isGoat(entry.species);
    const reusable = !goat || cached.goatCheck === goatCheck;
    const key =
        entry.id +
        ":" +
        entry.petId +
        ":" +
        entry.species +
        ":" +
        entry.source +
        ":" +
        entry.version,
      existing = cached.examples.filter(
        (e) =>
          e.id === entry.id &&
          e.petId === entry.petId &&
          e.species === entry.species &&
          e.source === entry.source &&
          e.version === entry.version,
      );
    if (reusable && existing.length) {
      examples.push(...existing);
      continue;
    }
    if (reusable && cached.skipped.includes(key)) {
      skipped.push(key);
      continue;
    }
    if (failed) continue;
    try {
      const bytes = await fetchImage(entry);
      if (!bytes?.length)
        throw Error("Recognition reference retrieval incomplete.");
      const images = bytes.map((b) => Buffer.from(b).toString("base64"));
      const frames = await encode(images);
      const additions: Example[] = [];
      // A reviewed clip may contain multiple animals. Only unambiguous frames become examples.
      for (const [frameIndex, detections] of frames.entries()) {
        if (detections.length !== 1) continue;
        const detection = detections[0];
        let detectedSpecies = detection.species;
        if (goat) {
          if (!possibleGoat(detection.species)) continue;
          detectedSpecies = await classifyAnimalCrop(
            await cropAnimal(images[frameIndex], detection.box),
          );
          if (detectedSpecies !== "goat") continue;
        } else if (!compatible(entry.species, detection.species)) continue;
        additions.push({
          ...entry,
          frameIndex,
          box: detection.box,
          embedding: detection.embedding,
          detectedSpecies,
        });
      }
      // Publish a clip's examples only once every frame has been checked.
      if (additions.length) examples.push(...additions);
      else skipped.push(key);
    } catch (error) {
      failed = true;
      failure = error;
    }
  }
  const temporary = path + ".tmp";
  await writeFile(
    temporary,
    JSON.stringify({
      model: modelVersion,
      format: 2,
      goatCheck,
      examples,
      skipped,
    }),
    { mode: 0o600 },
  );
  await rename(temporary, path);
  if (failed) throw failure;
  return coherentReferences(examples);
}
