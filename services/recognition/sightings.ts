import { mkdir, readdir, stat, writeFile, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { beginCapture } from "../bridge/capture-files";
import {
  replayFrames,
  nextReplay,
  movieInput,
  sampleFrames,
  type CameraWatch,
} from "./replays";
import { encode } from "./client";
import {
  cameraKinds,
  type CameraKind,
} from "../../apps/web/src/lib/camera-events";

type RequestBridge = (path: string, init?: RequestInit) => Promise<Response>;
const path = "/api/bridge/sightings";
const json = (body: object) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
async function spaceAvailable(dir: string, needed: number) {
  const limit = Number(process.env.MAX_RECORDING_BYTES ?? 10 * 1024 ** 3);
  if (!Number.isSafeInteger(limit) || limit < 1024 ** 3) return false;
  let used = 0;
  for (const name of await readdir(dir)) {
    if (/\.(mp4|jpg)$/.test(name))
      used += (await stat(resolve(dir, name))).size;
  }
  return used + needed <= limit;
}

type MotionPolicy = { threshold: number; minimumFrames: number };

// FFmpeg compares sparse samples. Its scene scores refer to
// source timestamps, so the thumbnail can show a changing frame, not a
// fixed offset or a still selected from the start of the batch.
async function movementFrame(frames: Buffer[], motion: MotionPolicy) {
  const { threshold, minimumFrames } = motion;
  if (
    !Number.isFinite(threshold) ||
    threshold < 0.001 ||
    threshold > 0.5 ||
    !Number.isInteger(minimumFrames) ||
    minimumFrames < 2 ||
    minimumFrames >= frames.length
  )
    return -1;
  const child = Bun.spawn(
    [
      "ffmpeg",
      "-hide_banner",
      "-loglevel",
      "error",
      "-f",
      "image2pipe",
      "-framerate",
      "1",
      "-vcodec",
      "mjpeg",
      "-i",
      "pipe:0",
      "-vf",
      `scale=320:-2,select='gt(scene,${threshold})',metadata=print:key=lavfi.scene_score:file='pipe\\:1'`,
      "-f",
      "null",
      "-",
    ],
    { stdin: Buffer.concat(frames), stdout: "pipe", stderr: "ignore" },
  );
  const timer = setTimeout(() => child.kill(), 10000);
  try {
    const metadata = await new Response(child.stdout).text();
    if (await child.exited) throw Error("Scene comparison unavailable.");
    const changes = new Map<number, number>();
    for (const m of metadata.matchAll(
      /pts_time:(\d+)\s+lavfi\.scene_score=([\d.]+)/g,
    )) {
      const index = Number(m[1]),
        score = Number(m[2]);
      if (index > 0 && index < frames.length && score >= threshold)
        changes.set(index, score);
    }
    if (changes.size < minimumFrames) return -1;
    return [...changes].sort((a, b) => b[1] - a[1])[0][0];
  } finally {
    clearTimeout(timer);
  }
}

export async function checkFrames(
  deviceId: string,
  startedAt: Date,
  frames: Buffer[],
  request: RequestBridge,
  detect = encode,
  dir = resolve(process.env.RECORDINGS_DIR ?? "apps/web/data/recordings"),
  motionAllowedDuringCapture = false,
  endedAt = new Date(),
  replay?: string,
  movie?: Buffer,
) {
  // The identity worker analyses saved motion clips separately. Running a
  // second full detector pass for each live camera can starve that worker.
  const detections = await detect(
    frames.map((f) => f.toString("base64")),
  ).catch((error) => {
    if (!motionAllowedDuringCapture) throw error;
    return [];
  });
  // Check consent again after inference, even if there are no detections.
  const check = await request(
    path,
    json({
      deviceId,
      ...(replay ? { replay } : {}),
      ...(motionAllowedDuringCapture || replay || movie
        ? { startedAt: startedAt.toISOString(), endedAt: endedAt.toISOString() }
        : {}),
    }),
  );
  if (!check.ok) return;
  const hit = detections.findIndex((d) => d.length > 0);
  let index = hit;
  let cameraEvents: CameraKind[] = [];
  if (hit < 0) {
    // Older servers omit the opt-in. A setting enabled mid-batch cannot
    // authorise saving any of the earlier non-animal snapshots.
    if (!motionAllowedDuringCapture) return;
    const consent = (await check.json()) as {
      saved?: boolean;
      motion?: MotionPolicy;
      signal?: { at: number; kinds: CameraKind[] };
    };
    if (consent?.saved !== true || !consent.motion) return;
    const event = consent.signal;
    if (
      event &&
      event.at >= +startedAt &&
      event.at < +endedAt &&
      Array.isArray(event.kinds)
    ) {
      cameraEvents = cameraKinds.filter((k) => event.kinds.includes(k));
    }
    index =
      event && cameraEvents.length
        ? Math.min(
            frames.length - 1,
            Math.round(
              ((event.at - +startedAt) * frames.length) /
                (+endedAt - +startedAt),
            ),
          )
        : await movementFrame(frames, consent.motion);
    if (index < 0) return;
  }
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const capture = await beginCapture(dir);
  const { filename } = capture;
  const video = resolve(dir, filename),
    thumbnail = video.replace(/\.mp4$/, ".jpg");
  const child = Bun.spawn(
    [
      "ffmpeg",
      "-hide_banner",
      "-loglevel",
      "error",
      ...(movie
        ? ["-threads", "1", "-max_pixels", "20000000", ...movieInput]
        : ["-f", "image2pipe", "-framerate", "1", "-vcodec", "mjpeg"]),
      "-i",
      "pipe:0",
      "-map",
      "0:v:0",
      "-map_metadata",
      "-1",
      "-map_chapters",
      "-1",
      "-an",
      ...(movie
        ? [
            "-vf",
            "setpts=PTS-STARTPTS,scale=w='min(1280,iw)':h='min(720,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
            "-t",
            String((+endedAt - +startedAt) / 1000),
            "-preset",
            "veryfast",
            "-crf",
            "23",
            "-threads",
            "1",
            "-fpsmax",
            "15",
          ]
        : ["-r", "10"]),
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      "-n",
      video,
    ],
    {
      stdin: movie ?? Buffer.concat(frames),
      stdout: "ignore",
      stderr: "ignore",
    },
  );
  const timer = setTimeout(() => child.kill(), 30000);
  let keep = false;
  try {
    if (await child.exited) throw Error("Could not encode sighting.");
    if (!(await spaceAvailable(dir, frames[index].length)))
      throw Error("Recording storage limit reached.");
    await writeFile(thumbnail, frames[index], { mode: 0o600, flag: "wx" });
    const data = {
      deviceId,
      filename,
      startedAt: startedAt.toISOString(),
      durationSeconds: movie
        ? Math.floor((+endedAt - +startedAt + 100) / 1000)
        : frames.length,
      source: hit >= 0 ? "animal-camera" : "motion-camera",
      homeAssistantSighting: true,
      ...(replay ? { replay: true } : {}),
      ...(cameraEvents.length ? { cameraEvents } : {}),
    };
    // An interrupted response may still have committed. Keep that clip for reconciliation.
    keep = true;
    const result = await request("/api/bridge/recordings", json(data));
    if (!result.ok) {
      // A server error may follow a committed insert. Reconcile it on disk.
      keep = result.status >= 500;
      throw Error("Camera no longer accepting sightings.");
    }
    await capture.finish();
  } finally {
    clearTimeout(timer);
    if (!keep) {
      await Promise.all([
        rm(video, { force: true }),
        rm(thumbnail, { force: true }),
      ]);
      await capture.finish();
    }
  }
}

type CaptureBatch = {
  startedAt: Date;
  endedAt: Date;
  frames: Buffer[];
  motionAllowed: boolean;
  movie?: Buffer;
};

export async function videoBatch(
  deviceId: string,
  after: number,
  request: RequestBridge,
  signal: AbortSignal = AbortSignal.timeout(39000),
): Promise<CaptureBatch | undefined> {
  const response = await request(
    path +
      "?" +
      new URLSearchParams({ deviceId, video: "1", after: String(after) }),
    { signal },
  );
  if (response.status === 204) return;
  const start = Number(response.headers.get("X-Niblie-Start"));
  const duration = Number(response.headers.get("X-Niblie-Duration"));
  if (
    !response.ok ||
    response.headers.get("content-type") !== "video/mp4" ||
    !Number.isSafeInteger(start) ||
    start < after ||
    start > Date.now() ||
    start < Date.now() - 60000 ||
    !Number.isSafeInteger(duration) ||
    duration < 4000 ||
    duration > 12000
  ) {
    await response.body?.cancel();
    throw Error("Invalid live camera segment.");
  }
  const movie = Buffer.from(await response.arrayBuffer());
  if (!movie.length || movie.length > 17 * 1024 ** 2)
    throw Error("Camera movie outside size limit.");
  const frames = await sampleFrames(movie, true, signal);
  if (Math.abs(duration - frames.length * 1000) > 1000)
    throw Error("Unexpected camera duration.");
  return {
    startedAt: new Date(start),
    endedAt: new Date(start + duration),
    frames,
    movie,
    motionAllowed: response.headers.get("X-Niblie-Motion") === "1",
  };
}

async function snapshotBatch(
  deviceId: string,
  request: RequestBridge,
  active: () => boolean,
  signal?: AbortSignal,
): Promise<CaptureBatch | undefined> {
  const startedAt = new Date(),
    frames: Buffer[] = [];
  let motionAllowed = true;
  for (let i = 0; i < 10; i++) {
    if (!active() || signal?.aborted) return;
    const start = Date.now();
    const response = await request(
      path + "?deviceId=" + deviceId,
      signal
        ? { signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]) }
        : undefined,
    );
    if (!response.ok || response.headers.get("content-type") !== "image/jpeg")
      throw Error("Camera unavailable.");
    if (response.headers.get("X-Niblie-Motion") !== "1") motionAllowed = false;
    frames.push(Buffer.from(await response.arrayBuffer()));
    await Bun.sleep(Math.max(0, 1000 - (Date.now() - start)));
  }
  return { startedAt, endedAt: new Date(), frames, motionAllowed };
}

// Snapshot batches cover the wait for a complete live segment. Keep at
// most four, and discard any that may overlap the returned video.
export async function streamOrSnapshots(
  deviceId: string,
  after: number,
  request: RequestBridge,
  active: () => boolean,
): Promise<CaptureBatch[] | undefined> {
  if (!active()) return;
  const snapshots: CaptureBatch[] = [];
  let unavailable = false;
  const stop = new AbortController();
  const live = videoBatch(
    deviceId,
    after,
    request,
    AbortSignal.any([stop.signal, AbortSignal.timeout(39000)]),
  )
    .then((batch) => {
      if (!batch) throw Error("No complete video segment.");
      return [
        // The server rejects HA clock skew beyond two seconds.
        ...snapshots.filter(
          (snapshot) => +snapshot.endedAt + 2000 <= +batch.startedAt,
        ),
        batch,
      ];
    })
    .catch((error) => {
      unavailable = true;
      throw error;
    });
  const backup = async () => {
    await Bun.sleep(1000);
    // A 12 s segment that began just before the capture window means
    // waiting up to 24 s. Keep sampling until video is ready or fails.
    do {
      let batch: CaptureBatch | undefined;
      try {
        batch = await snapshotBatch(deviceId, request, active, stop.signal);
      } catch (error) {
        if (!snapshots.length) throw error;
        // A failing still-image endpoint need not mean a failed stream.
        return live.catch(() => snapshots);
      }
      if (!batch || !active() || stop.signal.aborted) return;
      snapshots.push(batch);
    } while (!unavailable && snapshots.length < 4);
    return snapshots;
  };
  try {
    return await Promise.any([live, backup()]);
  } finally {
    stop.abort();
  }
}

// Slow detectors apply backpressure instead of accumulating private frames.
async function capture(
  deviceId: string,
  request: RequestBridge,
  active: () => boolean,
  streams: () => boolean,
) {
  let processing = Promise.resolve();
  let after = Date.now(),
    retry = 0,
    nextCheck = 0;
  let backoff = 10000;
  const deferStream = () => {
    retry = Date.now() + backoff;
    backoff = Math.min(120000, backoff * 2);
  };
  try {
    while (active()) {
      const tryStream = streams() && Date.now() >= retry;
      if (tryStream && nextCheck > Date.now())
        await Bun.sleep(nextCheck - Date.now());
      if (!active()) return;
      let batches: CaptureBatch[] | undefined;
      try {
        if (tryStream && streams()) {
          batches = await streamOrSnapshots(deviceId, after, request, active);
        } else {
          const snapshot = await snapshotBatch(deviceId, request, active);
          if (snapshot) batches = [snapshot];
        }
      } catch {
        // Both sources may be offline. Keep stream backoff across rediscovery.
        if (!active()) return;
        if (tryStream) deferStream();
        console.warn("Home Assistant camera unavailable. Retrying.");
        await Bun.sleep(10000);
        continue;
      }
      const last = batches?.at(-1);
      if (!batches || !last) return;
      if (last.movie) {
        backoff = 10000;
        retry = 0;
      } else if (tryStream) {
        deferStream();
        console.warn(
          "Live camera video unavailable. Using snapshots temporarily.",
        );
      }
      // Bound the queue to one capture result while the preceding result
      // drains. Subsequent captures can overlap processing an entire batch.
      await processing;
      if (!active()) return;
      for (const {
        startedAt,
        endedAt,
        frames,
        motionAllowed,
        movie,
      } of batches) {
        after = movie ? +startedAt + 1 : +endedAt;
        nextCheck = movie
          ? +endedAt + Math.min(8000, (+endedAt - +startedAt) * 0.7)
          : 0;
        // Allow HA's recorder to commit the final transitions in the window.
        // Keep collecting the next batch concurrently with this delay.
        processing = processing
          .then(async () => {
            if (!active()) return;
            if (motionAllowed)
              await Bun.sleep(Math.max(0, +endedAt + 5500 - Date.now()));
            if (!active()) return;
            await checkFrames(
              deviceId,
              startedAt,
              frames,
              request,
              motionAllowed ? async () => [] : encode,
              undefined,
              motionAllowed,
              endedAt,
              undefined,
              movie,
            );
          })
          .catch(() => {
            console.error("Animal detection or sighting storage unavailable.");
          });
      }
    }
  } finally {
    await processing;
  }
}

export async function monitorSightings(
  request: RequestBridge,
  devices: Set<string>,
  stopped: () => boolean,
) {
  const running = new Map<string, Promise<void>>();
  const lastSeen = new Map<string, string>();
  const live = new Map<string, boolean>();
  while (!stopped()) {
    try {
      const response = await request(path);
      if (!response.ok) throw Error();
      const { cameras } = (await response.json()) as {
        cameras: CameraWatch[];
      };
      devices.clear();
      live.clear();
      for (const camera of cameras) {
        const { deviceId } = camera;
        if (!/^[a-f0-9-]{36}$/.test(deviceId)) continue;
        devices.add(deviceId);
        if (camera.recorded) {
          const event = nextReplay(camera, lastSeen.get(deviceId));
          if (!event || running.has(deviceId)) continue;
          const job = async () => {
            const response = await request(
              path +
                "?" +
                new URLSearchParams({
                  deviceId,
                  replay: event.key,
                  at: String(event.at),
                }),
            );
            const allowMotion =
              !!camera.motion &&
              response.headers.get("X-Niblie-Motion") === "1";
            const frames = await replayFrames(response);
            if (stopped() || !devices.has(deviceId)) return;
            await checkFrames(
              deviceId,
              new Date(event.at),
              frames,
              request,
              allowMotion ? async () => [] : encode,
              undefined,
              allowMotion,
              new Date(event.at + frames.length * 1000),
              event.key,
            );
            lastSeen.set(deviceId, event.key);
          };
          running.set(
            deviceId,
            job()
              .catch(() => {
                console.error("Camera event preview unavailable. Retrying.");
              })
              .finally(() => running.delete(deviceId)),
          );
          continue;
        }
        live.set(deviceId, camera.video === true);
        if (!running.has(deviceId))
          running.set(
            deviceId,
            capture(
              deviceId,
              request,
              () => !stopped() && live.has(deviceId),
              () => !!live.get(deviceId),
            )
              .catch(() => {
                console.error("Home Assistant camera unavailable. Retrying.");
              })
              .finally(() => running.delete(deviceId)),
          );
      }
    } catch {
      devices.clear();
      live.clear();
      console.error("Sighting discovery unavailable. Retrying.");
    }
    await Bun.sleep(15000);
  }
  await Promise.all(running.values());
}
