import { animalPresence } from "./animal-presence";
import { beginCapture } from "./capture-files";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
const [deviceId, streamKey, duration = "120"] = process.argv.slice(2);
if (
  !deviceId ||
  !/^[a-f0-9-]{36}$/.test(deviceId) ||
  !streamKey ||
  !/^[a-zA-Z0-9_-]{1,80}$/.test(streamKey)
)
  throw new Error(
    "Usage: bun services/bridge/record.ts DEVICE_UUID STREAM_KEY [SECONDS]",
  );
const seconds = Number(duration);
if (!Number.isInteger(seconds) || seconds < 1 || seconds > 3600)
  throw new Error("Duration must be 1–3600 seconds.");
const token = process.env.BRIDGE_INGEST_TOKEN;
if (!token || token.length < 32)
  throw new Error("Set BRIDGE_INGEST_TOKEN in the worker environment.");
const dir = resolve(process.env.RECORDINGS_DIR ?? "apps/web/data/recordings");
await mkdir(dir, { recursive: true });
const { filename, finish } = await beginCapture(dir);
const startedAt = new Date().toISOString();
const result = Bun.spawn(
  [
    "ffmpeg",
    "-hide_banner",
    "-loglevel",
    "error",
    "-nostdin",
    "-rtsp_transport",
    "tcp",
    "-i",
    `${process.env.CAMERA_RTSP_BASE ?? "rtsp://127.0.0.1:8554"}/${streamKey}`,
    "-t",
    String(seconds),
    "-map",
    "0:v:0",
    "-an",
    "-c:v",
    "copy",
    "-movflags",
    "+faststart",
    resolve(dir, filename),
  ],
  { stdout: "ignore", stderr: "pipe" },
);
if ((await result.exited) !== 0)
  throw new Error(
    "Recording failed. Check the bridge and camera. The incomplete file was not registered.",
  );
const probe = Bun.spawn(
  [
    "ffprobe",
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "json",
    resolve(dir, filename),
  ],
  { stdout: "pipe", stderr: "ignore" },
);
const metadata = (await new Response(probe.stdout).json()) as {
  format?: { duration?: string };
};
const measuredDuration = Number(metadata.format?.duration);
if (
  (await probe.exited) ||
  !Number.isFinite(measuredDuration) ||
  measuredDuration <= 0
)
  throw new Error(
    "Video was saved but its duration could not be verified. It was not registered.",
  );
if (process.env.MOTION_ONLY === "true") {
  let threshold = Number(process.env.MOTION_THRESHOLD ?? "0.025"),
    minimumFrames = 3;
  try {
    const url = new URL(
      "/api/bridge/recording-settings",
      process.env.NIBLIE_API_URL ??
        process.env.PETS_API_URL ??
        "http://localhost:3000",
    );
    url.searchParams.set("deviceId", deviceId);
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error("Settings unavailable");
    const settings = (await response.json()) as {
      threshold: number;
      minimumFrames: number;
    };
    if (
      !Number.isFinite(settings.threshold) ||
      settings.threshold < 0.001 ||
      settings.threshold > 0.5 ||
      !Number.isInteger(settings.minimumFrames) ||
      settings.minimumFrames < 2 ||
      settings.minimumFrames > 10
    )
      throw new Error("Invalid settings");
    threshold = settings.threshold;
    minimumFrames = settings.minimumFrames;
  } catch {
    console.error(
      "Recording settings unavailable; using local motion fallback.",
    );
  }

  if (!Number.isFinite(threshold) || threshold < 0.001 || threshold > 0.5)
    throw new Error("Invalid motion threshold.");
  const motion = Bun.spawn(
    [
      "ffmpeg",
      "-hide_banner",
      "-loglevel",
      "error",
      "-nostdin",
      "-i",
      resolve(dir, filename),
      "-vf",
      `fps=2,scale=320:-2,select='gt(scene,${threshold})'`,
      "-an",
      "-f",
      "null",
      "-",
      "-progress",
      "pipe:1",
    ],
    { stdout: "pipe", stderr: "ignore" },
  );
  const progress = await new Response(motion.stdout).text();
  if (await motion.exited)
    throw new Error(
      "Motion analysis failed; original clip kept for inspection.",
    );
  const frames =
    Array.from(progress.matchAll(/^frame=(\d+)/gm), (m) => Number(m[1])).at(
      -1,
    ) ?? 0;
  if (frames < minimumFrames) {
    await rm(resolve(dir, filename));
    await finish();
    console.log("Quiet camera chunk discarded before registration.");
    process.exit(0);
  }
}
let animalThumbnail: Uint8Array | undefined;
let animalDetected = false;
if (
  process.env.ANIMAL_ONLY === "true" ||
  process.env.CLASSIFY_ANIMALS === "true"
) {
  let presence;
  try {
    presence = await animalPresence(resolve(dir, filename), measuredDuration);
  } catch {
    if (process.env.ANIMAL_ONLY === "true")
      throw new Error(
        "Animal detection unavailable; strict animal-only recording stopped for this chunk.",
      );
    console.error(
      "Animal detection unavailable; preserving motion recording without an AI label.",
    );
    presence = { visible: false, thumbnail: undefined };
  }

  animalThumbnail = presence.thumbnail;
  animalDetected = presence.visible;
  if (!presence.visible && process.env.ANIMAL_ONLY === "true") {
    await rm(resolve(dir, filename));
    await finish();
    console.log(
      "No animal detected in sampled frames; temporary chunk discarded before registration.",
    );
    process.exit(0);
  }
}
if (animalThumbnail) {
  await writeFile(
    resolve(dir, filename.replace(/\.mp4$/, ".jpg")),
    animalThumbnail,
  );
} else {
  const thumbnail = Bun.spawn(
    [
      "ffmpeg",
      "-hide_banner",
      "-loglevel",
      "error",
      "-nostdin",
      "-ss",
      String(Math.min(2, measuredDuration / 2)),
      "-i",
      resolve(dir, filename),
      "-frames:v",
      "1",
      "-vf",
      "scale=640:-2",
      "-q:v",
      "3",
      "-y",
      resolve(dir, filename.replace(/\.mp4$/, ".jpg")),
    ],
    { stdout: "ignore", stderr: "ignore" },
  );
  if (await thumbnail.exited)
    throw new Error(
      "Video was saved but thumbnail creation failed. It was not registered.",
    );
}
const response = await fetch(
  new URL(
    "/api/bridge/recordings",
    process.env.NIBLIE_API_URL ??
      process.env.PETS_API_URL ??
      "http://localhost:3000",
  ),
  {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      deviceId,
      filename,
      startedAt,
      durationSeconds: Math.max(1, Math.round(measuredDuration)),
      source: animalDetected
        ? "animal-camera"
        : process.env.MOTION_ONLY === "true"
          ? "motion-camera"
          : "local-camera",
    }),
  },
);
if (!response.ok)
  throw new Error(
    `Video registration failed (${response.status}). Check the server and retry registration within 24 hours.`,
  );
await finish();
console.log("Saved and registered one private camera recording.");
