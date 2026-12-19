import { randomUUID } from "node:crypto";
import { HttpError } from "./http-error";
import type { LiveBuffer } from "./hls-buffer";

type Viewer = {
  deviceId: string;
  householdId: string;
  viewer: string;
  streamKey: string;
};
type Stream = { key: string; source: Promise<LiveBuffer>; readers: number };
type Session = Viewer & {
  stream: Stream;
  timeout: ReturnType<typeof setTimeout>;
};
const expired = () =>
  new HttpError(404, "Reopen the camera to start a new stream.");
const invalid = () =>
  new HttpError(502, "The camera returned an invalid stream.");

function response(body: BodyInit, type = "application/vnd.apple.mpegurl") {
  return new Response(body, {
    headers: {
      "Content-Type": type,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
}

// Expose only a local sequence number. Never forward bridge URLs,
// filenames, keys or other URI-bearing HLS directives.
export function mediaPlaylist(body: string, session: string) {
  const lines = body.trim().split(/\r?\n/);
  if (lines.shift() !== "#EXTM3U" || lines.length > 100) throw invalid();
  let count = 0;
  const result = lines.map((line) => {
    if (
      /^#EXT-X-(VERSION|TARGETDURATION|MEDIA-SEQUENCE):\d+$/.test(line) ||
      /^#EXTINF:\d+(?:\.\d+)?,?$/.test(line) ||
      line === "#EXT-X-INDEPENDENT-SEGMENTS" ||
      line === "#EXT-X-DISCONTINUITY"
    )
      return line;
    const item = /^(\d{1,12})\.ts$/.exec(line);
    if (!item) throw invalid();
    count++;
    return "segment.ts?session=" + session + "&n=" + item[1];
  });
  if (!count) throw invalid();
  return ["#EXTM3U", ...result, ""].join("\n");
}

// The route authenticates each request. Handles additionally bind a player
// to its original viewer, camera and household. Never start a process per tab.
export function createHlsRelay(
  open: (key: string) => Promise<LiveBuffer>,
  ttl = 30000,
) {
  const sessions = new Map<string, Session>();
  const buffers = new Map<string, Stream>();
  function release(session: string) {
    const row = sessions.get(session);
    if (!row) return;
    clearTimeout(row.timeout);
    sessions.delete(session);
    if (--row.stream.readers === 0) {
      if (buffers.get(row.stream.key) === row.stream)
        buffers.delete(row.stream.key);
      void row.stream.source.then(
        (source) => source.close(),
        () => {},
      );
    }
  }
  function touch(session: string) {
    const timeout = setTimeout(() => release(session), ttl);
    timeout.unref();
    return timeout;
  }
  return async function relay(request: Request, file: string, access: Viewer) {
    if (file === "index.m3u8") {
      const cameraKey = JSON.stringify([
        access.householdId,
        access.deviceId,
        access.streamKey,
      ]);
      if (sessions.size >= 128)
        throw new HttpError(429, "Too many open streams. Try again shortly.");
      let stream = buffers.get(cameraKey);
      if (stream && (await stream.source).closed) {
        if (buffers.get(cameraKey) === stream) buffers.delete(cameraKey);
        stream = buffers.get(cameraKey);
      }
      if (!stream) {
        if (buffers.size >= 8)
          throw new HttpError(
            429,
            "Too many active cameras. Try again shortly.",
          );
        stream = { key: cameraKey, source: open(access.streamKey), readers: 0 };
        buffers.set(cameraKey, stream);
      }
      const session = randomUUID();
      stream.readers++;
      sessions.set(session, { ...access, stream, timeout: touch(session) });
      try {
        await stream.source;
        return response(
          "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=4000000\nplaylist.m3u8?session=" +
            session +
            "\n",
        );
      } catch (e) {
        release(session);
        throw e;
      }
    }
    const query = new URL(request.url).searchParams;
    const session = query.get("session") ?? "";
    const row = sessions.get(session);
    if (
      !row ||
      row.viewer !== access.viewer ||
      row.streamKey !== access.streamKey ||
      row.deviceId !== access.deviceId ||
      row.householdId !== access.householdId
    )
      throw expired();
    const source = await row.stream.source;
    if (source.closed) {
      release(session);
      throw expired();
    }
    if (file === "playlist.m3u8") {
      clearTimeout(row.timeout);
      row.timeout = touch(session);
      return response(
        mediaPlaylist(await source.playlist(request.signal), session),
      );
    }
    const n = query.get("n");
    if (file !== "segment.ts" || !n || !/^\d{1,12}$/.test(n)) throw expired();
    return response(await source.segment(n), "video/mp2t");
  };
}
