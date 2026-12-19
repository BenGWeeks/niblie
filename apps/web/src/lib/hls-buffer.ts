import { spawn, type ChildProcess } from "node:child_process";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { setTimeout as wait } from "node:timers/promises";
import { HttpError } from "./http-error";

export type LiveBuffer = {
  closed: boolean;
  playlist: (signal: AbortSignal) => Promise<string>;
  segment: (number: string) => Promise<Uint8Array<ArrayBuffer>>;
  close: () => void;
};
type FetchStream = (
  streamKey: string,
  signal: AbortSignal,
) => Promise<Response>;

const failure = () =>
  new HttpError(
    503,
    "The camera stopped sending live video. Reconnect to try again.",
  );

// The bridge's short pseudo-HLS chunks can end mid-GOP. Chromium and
// native players need a sliding window starting at an actual keyframe.
// Remux one H.264 stream per camera without decoding or re-encoding video.
export async function openLiveBuffer(
  streamKey: string,
  fetchStream: FetchStream,
): Promise<LiveBuffer> {
  const abort = new AbortController();
  const directory = await mkdtemp(
    join(process.platform === "linux" ? "/dev/shm" : tmpdir(), "niblie-live-"),
  );
  let processHandle: ChildProcess | undefined;
  let lastData = Date.now();
  let stopped = false;
  let lastPlaylist = "";
  let lastProgress = Date.now();
  const timeout = setInterval(() => {
    if (Date.now() - lastData > 15_000 || Date.now() - lastProgress > 30_000)
      close();
  }, 2000);
  timeout.unref();

  function close() {
    if (stopped) return;
    stopped = true;
    clearInterval(timeout);
    abort.abort();
    if (processHandle?.exitCode === null) processHandle.kill("SIGKILL");
    void rm(directory, { force: true, recursive: true }).catch(() =>
      console.warn("Live video buffer cleanup failed."),
    );
  }
  try {
    const res = await fetchStream(streamKey, abort.signal);
    if (
      stopped ||
      !res.ok ||
      !res.body ||
      res.headers.get("content-type")?.split(";")[0].toLowerCase() !==
        "video/mp2t"
    ) {
      await res.body?.cancel();
      throw failure();
    }
    const ffmpeg = spawn(
      "ffmpeg",
      [
        "-hide_banner",
        "-loglevel",
        "error",
        "-analyzeduration",
        "1000000",
        "-probesize",
        "400000",
        "-protocol_whitelist",
        "pipe",
        "-f",
        "mpegts",
        "-i",
        "pipe:0",
        "-map",
        "0:v:0",
        "-map",
        "0:a:0?",
        "-c:v",
        "copy",
        "-c:a",
        "aac",
        "-f",
        "hls",
        "-hls_time",
        "1",
        "-hls_list_size",
        "6",
        "-hls_delete_threshold",
        "2",
        "-hls_flags",
        "independent_segments+delete_segments+temp_file",
        "-hls_segment_filename",
        "%d.ts",
        "live.m3u8",
      ],
      {
        cwd: directory,
        stdio: ["pipe", "ignore", "ignore"],
        env: { PATH: process.env.PATH, NODE_ENV: process.env.NODE_ENV },
      },
    );
    processHandle = ffmpeg;
    ffmpeg.once("error", close);
    ffmpeg.once("close", close);
    const body = res.body;
    async function* chunks() {
      for await (const chunk of body) {
        lastData = Date.now();
        yield chunk;
      }
    }
    void pipeline(chunks(), ffmpeg.stdin, { signal: abort.signal }).catch(
      close,
    );
    return {
      get closed() {
        return stopped;
      },
      close,
      async playlist(signal) {
        const start = Date.now();
        while (!stopped && Date.now() - start < 12_000) {
          signal.throwIfAborted();
          const contents = await readFile(
            join(directory, "live.m3u8"),
            "utf8",
          ).catch(() => "");
          if ((contents.match(/#EXTINF:/g) ?? []).length >= 2) {
            if (contents !== lastPlaylist) {
              lastProgress = Date.now();
              lastPlaylist = contents;
            }
            return contents;
          }
          await wait(120, undefined, { signal });
        }
        if (!lastPlaylist) close();
        throw failure();
      },
      async segment(n) {
        if (stopped || !/^\d{1,12}$/.test(n)) throw failure();
        // FFmpeg creates these segments in a private runtime directory.
        const filepath = join(/* turbopackIgnore: true */ directory, n + ".ts");
        const details = await stat(/* turbopackIgnore: true */ filepath).catch(
          () => null,
        );
        if (!details || details.size > 8 * 1024 * 1024)
          throw new HttpError(404, "Video segment unavailable.");
        const bytes = await readFile(/* turbopackIgnore: true */ filepath).catch(
          () => null,
        );
        if (!bytes) throw new HttpError(404, "Video segment expired.");
        return new Uint8Array(bytes);
      },
    };
  } catch {
    close();
    throw failure();
  }
}
