import { clearSubjects } from "./recovery";
import { monitorSightings } from "./sightings";
import { readFile } from "node:fs/promises";
import { coversDetections } from "./matching";
import { cropAnimal, sampleFrames } from "./frames";
import { encode, gallery } from "./client";
import {
  TruncatedAppearanceResult,
  verifyAppearance,
  verifyPresence,
} from "./verify";
import { matchMoment, supportsTarget, type Reference } from "./matching";
import { diagnosticId, RetryQueue, versions, type Manifest } from "./queue";

const origin =
    process.env.NIBLIE_API_URL ??
    process.env.PETS_API_URL ??
    "http://localhost:3000",
  token = process.env.BRIDGE_INGEST_TOKEN;
if (!token || token.length < 32) throw Error("Set private bridge credentials.");
const config = JSON.parse(
  await readFile(
    process.env.RECORDER_CONFIG ?? "services/bridge/recorders.local.json",
    "utf8",
  ).catch((e) => {
    if (e.code === "ENOENT" && !process.env.RECORDER_CONFIG)
      return '{"cameras":[]}';
    throw e;
  }),
) as { cameras: { deviceId: string }[] };
const onlyRecording = process.argv
  .find((v) => v.startsWith("--recording="))
  ?.slice("--recording=".length);
if (onlyRecording && !/^[a-f0-9-]{36}$/.test(onlyRecording))
  throw Error("Invalid moment selection.");
const appearanceModel = process.env.LOCAL_VISION_MODEL ?? "qwen3.5:4b";
const excluded = new Set(
  (process.env.RECOGNITION_EXCLUDED_MOMENTS ?? "").split(","),
);
const queue = new RetryQueue();
let stopping = false;
for (const s of ["SIGTERM", "SIGINT"] as const)
  process.on(s, () => {
    stopping = true;
  });
async function request(path: string, init?: RequestInit) {
  return fetch(new URL(path, origin), {
    ...init,
    headers: { Authorization: `Bearer ${token}`, ...init?.headers },
    redirect: "error",
    signal: init?.signal ?? AbortSignal.timeout(15000),
  });
}
async function cycle(deviceId: string) {
  if (!/^[a-f0-9-]{36}$/.test(deviceId)) throw Error("Invalid device binding.");
  const base = `/api/bridge/recognition?deviceId=${deviceId}`;
  const response = await request(base + "&manifest=1");
  if (!response.ok) throw Error("Recognition references unavailable.");
  const data = (await response.json()) as Manifest;
  const references = data.references.filter((r) => !excluded.has(r.id));
  const { referenceVersion, pipelineVersion } = versions(
    references,
    data.animals,
    appearanceModel,
  );
  const queueResponse = await request(
    base +
      `&revision=${referenceVersion}&pipeline=${pipelineVersion}` +
      (onlyRecording ? `&recordingId=${onlyRecording}` : ""),
  );
  if (!queueResponse.ok) throw Error("Pending recognition queue unavailable.");
  const snapshot = (await queueResponse.json()) as Manifest;
  // The index may have changed between the two reads. Restart with a consistent snapshot.
  const current = versions(
    snapshot.references.filter((r) => !excluded.has(r.id)),
    snapshot.animals,
    appearanceModel,
  );
  if (
    current.referenceVersion !== referenceVersion ||
    current.pipelineVersion !== pipelineVersion
  )
    return;
  const pending = queue.batch(
    snapshot.pending,
    referenceVersion,
    pipelineVersion,
    { onlyRecording, animals: snapshot.animals },
  );
  if (!pending.length) return;

  async function referenceImages(entry: Reference) {
    if (entry.source === "confirmed-still") {
      if (!entry.filename || !entry.durationSeconds || !entry.preview)
        throw Error("Missing reviewed frame.");
      const { phase, frame, box } = entry.preview;
      const stills = await sampleFrames(
        entry.filename,
        entry.durationSeconds,
        12,
        phase,
      );
      return [await cropAnimal(stills[frame], box)];
    }
    if (
      entry.source === "confirmed-moment" &&
      entry.filename &&
      entry.durationSeconds
    )
      return sampleFrames(entry.filename, entry.durationSeconds);
    const r = await request(base + `&referenceId=${entry.id}`);
    if (!r.ok) throw Error("Reference unavailable.");
    return [Buffer.from(await r.arrayBuffer()).toString("base64")];
  }
  let activeReference = "";
  const examples = await gallery(
    deviceId,
    references,
    async (entry) => {
      activeReference = diagnosticId(entry.id);
      return (await referenceImages(entry)).map(
        (s) => new Uint8Array(Buffer.from(s, "base64")),
      );
    },
    () => stopping,
  ).catch(() => {
    if (stopping) return null;
    console.error(
      `Recognition index unavailable; reference=${activeReference || "unknown"}. Retrying without publishing a partial index.`,
    );
    return null;
  });
  if (!examples) return;
  console.log(
    `Recognition reference library: ${examples.length} usable examples; ${pending.length} moments queued.`,
  );
  for (const clip of pending) {
    if (stopping) return;
    let stage = "sample";
    try {
      const retry = clip.recognition?.retryPreview;
      const images = await sampleFrames(
        clip.filename,
        clip.durationSeconds,
        12,
        retry?.phase ?? "middle",
      );
      stage = "encode";
      const skipped = retry ? undefined : clip.recognition?.skippedPreviews;
      const raw = await encode(images, skipped ? 0.25 : 0.35, !!skipped);
      const frames = skipped
        ? raw.map((frame, i) => clearSubjects(frame, skipped, "middle", i))
        : raw;
      let extraImages: string[] = [];
      let extraPhase: "start" | "detail" = "start";
      const excludedPetIds = clip.recognition?.excludedPetIds ?? [];
      // Sample the interleaved frames even when the original view was
      // unusable. Both passes must independently meet the usual thresholds.
      const recover = async () => {
        const middle = await matchMoment(
          frames,
          examples,
          undefined,
          excludedPetIds,
        );
        if (clip.durationSeconds < 12) return middle;
        stage = "sample-between";
        extraImages = await sampleFrames(
          clip.filename,
          clip.durationSeconds,
          12,
          "start",
        );
        stage = "encode-between";
        const between = await encode(extraImages, 0.25, true);
        const start = await matchMoment(
          between.map((frame, i) => clearSubjects(frame, skipped!, "start", i)),
          examples,
          undefined,
          excludedPetIds,
        );
        const best =
          start.result.matches.length > middle.result.matches.length
            ? { ...start, alternate: true }
            : middle;
        best.result.maxVisibleAnimals = Math.max(
          middle.result.maxVisibleAnimals,
          start.result.maxVisibleAnimals,
          0,
        );
        return best;
      };
      const { result, evidence, alternate } = skipped
        ? await recover()
        : await matchMoment(
            frames,
            examples,
            !retry && clip.durationSeconds >= 6
              ? async () => {
                  stage = "sample-between";
                  extraImages = await sampleFrames(
                    clip.filename,
                    clip.durationSeconds,
                    12,
                    "start",
                  );
                  stage = "encode-between";
                  return encode(extraImages, 0.35);
                }
              : undefined,
            excludedPetIds,
            async () => {
              stage = "sample-detail";
              extraPhase = "detail";
              extraImages = await sampleFrames(
                clip.filename,
                clip.durationSeconds,
                12,
                extraPhase,
              ).catch(() => []);
              if (extraImages.length !== 12) return [];
              stage = "encode-detail";
              return encode(extraImages, 0.35);
            },
            retry?.phase,
          );
      const evidenceImages = alternate ? extraImages : images;
      const verified = [];
      for (const match of result.matches) {
        const animal = data.animals.find((a) => a.id === match.petId);
        const support = evidence.get(match.petId);
        if (!animal || !support) throw Error("Missing supporting evidence.");
        if (
          retry &&
          (verified.length ||
            !support.observations.some((o) => supportsTarget(retry, o)))
        )
          continue;
        stage = "query-crop";
        const relevant: string[] = [];
        for (const { frameIndex, box } of support.observations)
          if (
            !retry ||
            supportsTarget(retry, {
              frameIndex,
              box,
              detectionScore: retry.detectionScore,
            })
          )
            relevant.push(await cropAnimal(evidenceImages[frameIndex], box));
        const refs: string[] = [];
        for (const e of support.references) {
          stage = "reference";
          const reference = (await referenceImages(e))[e.frameIndex ?? 0];
          if (!reference) throw Error("Appearance reference unavailable.");
          // Format 2 caches from earlier workers only stored single-animal frames.
          // Reuse that frame when an older entry has no stored crop coordinates.
          refs.push(e.box ? await cropAnimal(reference, e.box) : reference);
        }
        stage = "appearance";
        if (await verifyAppearance(relevant, refs, animal)) {
          const best = support.observations[0];
          verified.push({
            ...match,
            preview: retry ?? {
              frame: best.frameIndex,
              phase: alternate ? extraPhase : ("middle" as const),
              box: best.box,
              detectionScore: best.detectionScore,
            },
          });
        }
      }
      const hadCandidate = result.matches.length > 0;
      result.matches = verified;
      result.status = verified.length ? "matched" : "uncertain";
      if (hadCandidate && !verified.length)
        result.reason =
          "Candidate identity failed the independent appearance check";
      stage = "presence";
      const presenceVerified = verified.length
        ? true
        : raw.some((f) => f.length)
          ? await verifyPresence(
              raw.flatMap((detections, index) =>
                detections.length ? [images[index]] : [],
              ),
            )
          : undefined;
      stage = "save";
      const saved = await request("/api/bridge/recognition", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deviceId,
          recordingId: clip.id,
          recoveryId: clip.recognition?.recoveryId,
          recognition: {
            ...result,
            ...(excludedPetIds.length ? { excludedPetIds } : {}),
            referenceVersion,
            pipelineVersion,
            appearanceChecked: hadCandidate,
            allDetectionsMatched:
              !alternate && !retry && coversDetections(frames, verified),
            ...(presenceVerified === undefined ? {} : { presenceVerified }),
            appearanceModel,
          },
        }),
      });
      if (!saved.ok && saved.status !== 409) throw Error("Match save failed.");
      queue.done(clip.id);
      if (saved.ok)
        console.log(
          `Moment identity: ${result.status}; ${result.matches.length} suggestions.`,
        );
    } catch (error) {
      if (error instanceof TruncatedAppearanceResult)
        stage = "appearance-truncated";
      const delay = queue.defer(clip.id);
      console.error(
        `Recognition failed; clip=${diagnosticId(clip.id)} stage=${stage} retry-in=${delay}s. Labels preserved.`,
      );
    }
  }
}
const monitored = new Set<string>();
const monitor =
  onlyRecording || process.argv.includes("--once")
    ? undefined
    : monitorSightings(request, monitored, () => stopping);
while (!stopping) {
  for (const id of new Set([
    ...config.cameras.map((c) => c.deviceId),
    ...monitored,
  ])) {
    if (stopping) break;
    try {
      await cycle(id);
    } catch {
      console.error(
        "Recognition cycle unavailable; will retry. Capture is independent.",
      );
    }
  }
  if (process.argv.includes("--once") || onlyRecording) break;
  await Bun.sleep(15000);
}
await monitor;
