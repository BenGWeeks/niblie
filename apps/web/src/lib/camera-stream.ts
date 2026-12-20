import { cameraEntity, homeAssistantUrl } from "./home-assistant";

type Connection = { url: string; token: string };
const unavailable = () => Error("Live camera video unavailable.");
const segment = /^(?:\.\/)?segment\/\d{1,16}\.m4s$/;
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
      !(seconds >= 2 && seconds <= 12)
    )
      throw unavailable();
    supported = true;
    const duration = Math.round(seconds * 1000);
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
  if (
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
) {
  const origin = homeAssistantUrl(connection.url);
  const id = cameraEntity.parse(entity);
  const signal = AbortSignal.any([request, AbortSignal.timeout(30000)]);
  const path = await openStream(origin, connection.token, id, signal);
  const base = new URL(path, origin);
  const manifest = (await read(base, 131072, signal)).toString("utf8");
  if (!/^(?:\.\/)?playlist\.m3u8\r?$/m.test(manifest)) throw unavailable();
  const media = (
    await read(new URL("playlist.m3u8", base), 131072, signal)
  ).toString("utf8");
  const next = nextSegment(media, after);
  if (!next) return;
  const video = Buffer.concat(
    await Promise.all([
      read(new URL("init.mp4", base), 1024 ** 2, signal),
      read(new URL(next.name, base), 16 * 1024 ** 2, signal),
    ]),
  );
  return { start: next.start, duration: next.duration, video };
}
