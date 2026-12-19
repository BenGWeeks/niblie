import { randomUUID } from "node:crypto";
import { HttpError } from "./http-error";

type Viewer = {
  deviceId: string;
  householdId: string;
  viewer: string;
  streamKey: string;
};
type Session = Viewer & { upstream: string; expires: number };
const ttl = 30_000;
const expired = () => new HttpError(404, "Reopen the camera to start a new stream.");
const invalid = () => new HttpError(502, "The camera returned an invalid stream.");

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

// Rebuild the small subset of HLS that go2rtc emits in MPEG-TS mode. Do not
// forward arbitrary URLs, keys, directives, or bridge session identifiers.
export function mediaPlaylist(body: string, upstream: string, session: string) {
  const lines = body.trim().split(/\r?\n/);
  if (lines.shift() !== "#EXTM3U" || lines.length > 100) throw invalid();
  let count = 0;
  const result = lines.map((line) => {
    if (/^#EXT-X-(VERSION|TARGETDURATION|MEDIA-SEQUENCE):\d+$/.test(line) ||
        /^#EXTINF:\d+(?:\.\d+)?,?$/.test(line) ||
        line === "#EXT-X-DISCONTINUITY") return line;
    const item = /^segment\.ts\?id=([\w-]+)&n=(\d{1,12})$/.exec(line);
    if (!item || item[1] !== upstream) throw invalid();
    count++;
    return "segment.ts?session=" + session + "&n=" + item[2];
  });
  if (!count) throw invalid();
  return ["#EXTM3U", ...result, ""].join("\n");
}

// Each request first passes the usual authenticated camera check. The opaque
// handle only maps that same viewer and camera to a short-lived bridge session.
export function createHlsRelay(
  fetchBridge: (path: string, init: RequestInit) => Promise<Response>,
) {
  const sessions = new Map<string, Session>();
  return async function relay(request: Request, file: string, access: Viewer) {
    const now = Date.now();
    for (const [key, row] of sessions)
      if (now >= row.expires) sessions.delete(key);
    const query = new URL(request.url).searchParams;
    const opts = { signal: request.signal };
    if (file === "index.m3u8") {
      if (sessions.size >= 128)
        throw new HttpError(429, "Too many open streams. Try again shortly.");
      const master = await fetchBridge(
        "/api/stream.m3u8?src=" + encodeURIComponent(access.streamKey), opts,
      );
      const lines = (await master.text()).trim().split(/\r?\n/);
      const playlist = /^hls\/playlist\.m3u8\?id=([\w-]{1,128})$/.exec(lines[2] ?? "");
      if (lines.length !== 3 || lines[0] !== "#EXTM3U" ||
          !/^#EXT-X-STREAM-INF:BANDWIDTH=\d+(?:,CODECS="[a-zA-Z0-9., -]+")?$/.test(lines[1]) ||
          !playlist) throw invalid();
      const session = randomUUID();
      sessions.set(session, { ...access, upstream: playlist[1], expires: Date.now() + ttl });
      return response(["#EXTM3U", lines[1], "playlist.m3u8?session=" + session, ""].join("\n"));
    }

    const session = query.get("session") ?? "";
    const row = sessions.get(session);
    if (!row || row.viewer !== access.viewer || row.streamKey !== access.streamKey ||
        row.deviceId !== access.deviceId || row.householdId !== access.householdId)
      throw expired();
    if (file === "playlist.m3u8") {
      const playlist = await fetchBridge("/api/hls/playlist.m3u8?id=" + row.upstream, opts);
      const mapped = mediaPlaylist(await playlist.text(), row.upstream, session);
      row.expires = Date.now() + ttl;
      return response(mapped);
    }
    const n = query.get("n");
    if (file !== "segment.ts" || !n || !/^\d{1,12}$/.test(n)) throw expired();
    const part = await fetchBridge("/api/hls/segment.ts?id=" + row.upstream + "&n=" + n, opts);
    if (part.headers.get("content-type")?.split(";")[0].toLowerCase() !== "video/mp2t" || !part.body) {
      await part.body?.cancel();
      throw invalid();
    }
    return response(part.body, "video/mp2t");
  };
}
