import { setTimeout as delay } from "node:timers/promises";
import { cameraEntity, homeAssistantUrl } from "./home-assistant";

type Connection = { url: string; token: string };
const unavailable = () => Error("Live camera video unavailable.");
const segment = /^(?:\.\/)?segment\/\d{1,16}\.m4s$/;
// Reject video for one whole segment after a settings change. The worker
// can still analyse fresh camera snapshots during this interval.
export function videoAfter(consent: Date | null) {
  return consent ? +consent + 12000 : 0;
}

const master = /^\/api\/hls\/[a-f0-9]{16,128}\/master_playlist\.m3u8$/;

// Only the web server contacts HA. Stream paths are temporary secrets and
// must never appear in logs, recordings, worker responses or browser URLs.
function openStream(
  origin: string,
  token: string,
  entity: string,
  signal: AbortSignal,
) {
  const url = new URL("/api/websocket", origin);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  signal.throwIfAborted();
  return new Promise<string>((resolve, reject) => {
    const ws = new WebSocket(url);
    let step = 0;
    const stop = (path?: string) => {
      signal.removeEventListener("abort", abort);
      ws.onmessage = ws.onclose = ws.onerror = null;
      ws.close();
      if (path) resolve(path);
      else reject(unavailable());
    };
    const abort = () => stop();
    ws.onclose = ws.onerror = abort;
    signal.addEventListener("abort", abort, { once: true });
    ws.onmessage = ({ data }) => {
      try {
        if (typeof data !== "string" || data.length > 65536) return stop();
        const message = JSON.parse(data);
        if (step === 0 && message.type === "auth_required") {
          step++;
          ws.send(JSON.stringify({ type: "auth", access_token: token }));
        } else if (step === 1 && message.type === "auth_ok") {
          step++;
          ws.send(
            JSON.stringify({
              id: 1,
              type: "camera/stream",
              entity_id: entity,
              format: "hls",
            }),
          );
        } else if (
          step === 2 &&
          message.type === "result" &&
          message.id === 1 &&
          message.success === true &&
          typeof message.result?.url === "string" &&
          master.test(message.result.url)
        ) {
          stop(message.result.url);
        } else stop();
      } catch {
        stop();
      }
    };
  });
}

export function nextSegment(playlist: string, after: number, now = Date.now()) {
  let start = NaN;
  let seconds = NaN;
  let mapped = false;
  let supported = false;
  for (const line of playlist.split(/\r?\n/)) {
    if (line === "#EXT-X-DISCONTINUITY") {
      start = NaN;
      seconds = NaN;
    }
    if (line.startsWith("#EXT-X-MAP:"))
      mapped = /^#EXT-X-MAP:URI="(?:\.\/)?init\.mp4"$/.test(line);
    if (line.startsWith("#EXT-X-PROGRAM-DATE-TIME:"))
      start = Date.parse(line.slice(line.indexOf(":") + 1));
    if (line.startsWith("#EXTINF:"))
      seconds = Number(line.slice(8).split(",")[0]);
    if (!line || line.startsWith("#")) continue;
    if (
      !mapped ||
      !segment.test(line) ||
      !Number.isFinite(start) ||
      !(seconds > 0 && seconds <= 12)
    )
      throw unavailable();
    const duration = Math.round(seconds * 1000);
    // A shortened segment during start-up can't satisfy the detector's
    // sample count. A later segment on the same playlist may still work.
    if (duration < 4000) {
      start += duration;
      seconds = NaN;
      continue;
    }
    supported = true;
    if (
      start >= after &&
      start >= now - 30000 &&
      start <= now &&
      start + duration <= now + 3500
    )
      return { start, duration, name: line };
    start += duration;
    seconds = NaN;
  }
  // A fresh low-latency playlist may only have parts. Never stitch them
  // together or substitute a recording which predates the capture window.
  if (!supported && !playlist.includes("#EXT-X-PART:")) throw unavailable();
}

async function read(url: URL, limit: number, signal: AbortSignal) {
  const response = await fetch(url, {
    cache: "no-store",
    redirect: "error",
    signal,
  });
  // Require a current HA response time before trusting its media timestamps.
  // If the clock is missing or skewed, stay on fresh snapshots.
  const sentAt = Date.parse(response.headers.get("date") ?? "");
  if (
    (url.pathname.endsWith("/playlist.m3u8") &&
      !(Math.abs(Date.now() - sentAt) <= 2000)) ||
    !response.ok ||
    !response.body ||
    Number(response.headers.get("content-length")) > limit
  ) {
    await response.body?.cancel();
    throw unavailable();
  }
  const reader = response.body.getReader();
  const parts: Uint8Array[] = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      limit -= value.length;
      if (limit < 0) throw unavailable();
      parts.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  if (!parts.length) throw unavailable();
  return Buffer.concat(parts);
}

export async function cameraVideo(
  connection: Connection,
  entity: string,
  after: number,
  request: AbortSignal,
  waitForSegment = false,
) {
  const origin = homeAssistantUrl(connection.url);
  const id = cameraEntity.parse(entity);
  const signal = AbortSignal.any([request, AbortSignal.timeout(30000)]);
  const path = await openStream(origin, connection.token, id, signal);
  const base = new URL(path, origin);
  const manifest = (await read(base, 131072, signal)).toString("utf8");
  if (!/^(?:\.\/)?playlist\.m3u8\r?$/m.test(manifest)) throw unavailable();
  // While HA finishes the next segment, reuse this request's authenticated
  // session. Never persist a stream URL between requests or across devices.
  const playlist = new URL("playlist.m3u8", base);
  const poll = async () =>
    nextSegment((await read(playlist, 131072, signal)).toString("utf8"), after);
  let next = await poll();
  // A warm stream may have just started a 12 s segment before our
  // cursor. Allow that segment to end and the next one to complete.
  for (let i = 0; waitForSegment && !next && i < 17; i++) {
    await delay(1500, undefined, { signal });
    next = await poll();
  }
  if (!next) return;
  const video = Buffer.concat(
    await Promise.all([
      read(new URL("init.mp4", base), 1024 ** 2, signal),
      read(new URL(next.name, base), 16 * 1024 ** 2, signal),
    ]),
  );
  return { start: next.start, duration: next.duration, video };
}
