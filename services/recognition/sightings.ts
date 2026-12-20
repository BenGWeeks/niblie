import { mkdir, readdir, stat, writeFile, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { beginCapture } from "../bridge/capture-files";
import { replayFrames, nextReplay, type CameraWatch } from "./replays";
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

// FFmpeg decodes the same 1 fps stream we save. Its scene scores refer to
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
      ...(motionAllowedDuringCapture || replay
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
      "-f",
      "image2pipe",
      "-framerate",
      "1",
      "-vcodec",
      "mjpeg",
      "-i",
      "pipe:0",
      "-an",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-r",
      "10",
      "-movflags",
      "+faststart",
      "-n",
      video,
    ],
    { stdin: Buffer.concat(frames), stdout: "ignore", stderr: "ignore" },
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
      durationSeconds: frames.length,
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

// Each camera has at most one batch in inference and one in memory. Slow
// detectors apply backpressure rather than accumulating private frames.
async function capture(
  deviceId: string,
  request: RequestBridge,
  active: () => boolean,
) {
  let processing = Promise.resolve();
  try {
    while (active()) {
      const startedAt = new Date(),
        frames: Buffer[] = [];
      let motionAllowed = true;
      for (let i = 0; i < 10; i++) {
        if (!active()) return;
        const start = Date.now();
        const response = await request(path + "?deviceId=" + deviceId);
        if (
          !response.ok ||
          response.headers.get("content-type") !== "image/jpeg"
        )
          throw Error("Camera unavailable.");
        if (response.headers.get("X-Niblie-Motion") !== "1")
          motionAllowed = false;
        frames.push(Buffer.from(await response.arrayBuffer()));
        await Bun.sleep(Math.max(0, 1000 - (Date.now() - start)));
      }
      const endedAt = new Date();
      await processing;
      if (!active()) return;
      // Allow HA's recorder to commit the final transitions in the window.
      // Keep collecting the next batch concurrently with this delay.
      processing = (async () => {
        if (motionAllowed) await Bun.sleep(5500);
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
        );
      })().catch(() => {
        console.error("Animal detection or sighting storage unavailable.");
      });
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
  const live = new Set<string>();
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
        live.add(deviceId);
        if (!running.has(deviceId))
          running.set(
            deviceId,
            capture(deviceId, request, () => !stopped() && live.has(deviceId))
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
