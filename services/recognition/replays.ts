/**
 * HA's multipart replay arrives as fast as it can be decoded. Sample by
 * frame index, never by network timing. The resulting silent contact sequence
 * is a preview, not a measurement of time spent at a feeder.
 */
export async function replayFrames(response: Response) {
  if (
    !response.ok ||
    !response.body ||
    !/^multipart\/x-mixed-replace\b/i.test(
      response.headers.get("content-type") ?? "",
    )
  ) {
    await response.body?.cancel();
    throw Error("Camera event unavailable.");
  }
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  const limit = 16 * 1024 * 1024;
  let remaining = limit;
  try {
    while (remaining > 0) {
      const { done, value } = await reader.read();
      if (done) break;
      const part = Buffer.from(value.subarray(0, remaining));
      remaining -= part.length;
      chunks.push(part);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  if (!chunks.length) throw Error("Empty camera replay.");
  return sampleFrames(Buffer.concat(chunks));
}

export const movieInput = ["-protocol_whitelist", "pipe", "-f", "mov"];

// Decode sparse analysis frames independently of the movie we keep. The
// decoder has no filesystem or network inputs and never processes audio.
export async function sampleFrames(
  input: Buffer,
  movie = false,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const child = Bun.spawn(
    [
      "ffmpeg",
      "-hide_banner",
      "-loglevel",
      "error",
      "-threads",
      "1",
      "-max_pixels",
      "20000000",
      ...(movie ? movieInput : ["-f", "mpjpeg"]),
      "-i",
      "pipe:0",
      "-an",
      "-vf",
      (movie ? "setpts=PTS-STARTPTS,fps=1" : "select='not(mod(n,15))'") +
        ",scale=960:540:force_original_aspect_ratio=decrease,pad=960:540:(ow-iw)/2:(oh-ih)/2",
      "-fps_mode",
      "vfr",
      "-frames:v",
      movie ? "12" : "10",
      "-threads",
      "1",
      "-c:v",
      "mjpeg",
      "-q:v",
      "3",
      "-f",
      "image2pipe",
      "pipe:1",
    ],
    { stdin: input, stdout: "pipe", stderr: "ignore" },
  );
  const stop = () => child.kill();
  const timer = setTimeout(stop, 15000);
  signal?.addEventListener("abort", stop, { once: true });
  try {
    const output = Buffer.from(await new Response(child.stdout).arrayBuffer());
    if (await child.exited) throw Error("Event replay could not be decoded.");
    // The encoder emits one standalone JPEG per selected frame.
    const frames: Buffer[] = [];
    const end = Buffer.from([0xff, 0xd9]);
    let start = 0;
    while (start < output.length) {
      const stop = output.indexOf(end, start + 2);
      if (stop < 0 || output[start] !== 0xff || output[start + 1] !== 0xd8)
        throw Error("Invalid event preview.");
      frames.push(output.subarray(start, stop + 2));
      start = stop + 2;
    }
    if (frames.length < 2) throw Error("No usable sequence in replay.");
    return frames;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
  }
}

export type CameraWatch = {
  deviceId: string;
  recorded?: boolean;
  video?: boolean;
  motion?: boolean;
  event?: { key: string; at: number };
};
export function nextReplay(camera: CameraWatch, previous?: string) {
  const event = camera.event;
  if (
    !camera.recorded ||
    !event ||
    !Number.isSafeInteger(event.at) ||
    !/^[0-9a-f]{32}$/.test(event.key) ||
    event.key === previous
  )
    return;
  return event;
}
