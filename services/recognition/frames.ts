import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
export async function sampleFrames(
  filename: string,
  duration: number,
  frameCount = 6,
  phase: "middle" | "start" = "middle",
) {
  if (!Number.isInteger(frameCount) || frameCount < 6 || frameCount > 12)
    throw Error("Use 6–12 sampled frames.");
  if (
    !/^[a-f0-9-]{36}\.mp4$/.test(filename) ||
    !Number.isFinite(duration) ||
    duration < 1
  )
    throw Error("Invalid private recording.");
  const dir = await mkdtemp(join(tmpdir(), "niblie-recognition-"));
  try {
    // fps normally chooses the middle of each interval. A half-interval
    // pad samples its start instead, with the same bounded frame count.
    const step = Math.max(0.5, duration / frameCount);
    const offset =
      phase === "start"
        ? `tpad=start_duration=${step / 2}:start_mode=clone,`
        : "";
    const child = Bun.spawn(
      [
        "ffmpeg",
        "-hide_banner",
        "-loglevel",
        "error",
        "-nostdin",
        "-i",
        resolve(
          process.env.RECORDINGS_DIR ?? "apps/web/data/recordings",
          filename,
        ),
        "-vf",
        `${offset}fps=1/${step},scale=960:-2`,
        "-frames:v",
        String(frameCount),
        join(dir, "%02d.jpg"),
      ],
      { stdout: "ignore", stderr: "ignore" },
    );
    const timer = setTimeout(() => child.kill(), 30000);
    try {
      if (await child.exited) throw Error("Could not sample moment.");
    } finally {
      clearTimeout(timer);
    }
    return await Promise.all(
      (await readdir(dir))
        .filter((n) => n.endsWith(".jpg"))
        .sort()
        .map(async (n) => (await readFile(join(dir, n))).toString("base64")),
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// The independent verifier should see the animal that actually won this vote.
// Clamp the added context against the source image, including edge detections.
export async function cropAnimal(image: string, box: number[]) {
  if (
    !image ||
    box.length !== 4 ||
    !box.every((v) => Number.isFinite(v) && Math.abs(v) < 100000)
  )
    throw Error("Invalid crop.");
  const [left, top, right, bottom] = box;
  if (right <= left || bottom <= top) throw Error("Empty crop.");
  const padX = (right - left) * 0.1,
    padY = (bottom - top) * 0.1;
  const x = Math.max(0, Math.floor(left - padX)),
    y = Math.max(0, Math.floor(top - padY));
  const w = Math.ceil(right + padX) - x,
    h = Math.ceil(bottom + padY) - y;
  const crop = `crop='min(iw-${x},${w})':'min(ih-${y},${h})':${x}:${y}`;
  const child = Bun.spawn(
    [
      "ffmpeg",
      "-hide_banner",
      "-loglevel",
      "error",
      "-nostdin",
      "-i",
      "pipe:0",
      "-vf",
      crop,
      "-frames:v",
      "1",
      "-q:v",
      "2",
      "-f",
      "image2pipe",
      "-c:v",
      "mjpeg",
      "pipe:1",
    ],
    { stdin: Buffer.from(image, "base64"), stdout: "pipe", stderr: "ignore" },
  );
  const timer = setTimeout(() => child.kill(), 10000);
  try {
    const bytes = await new Response(child.stdout).arrayBuffer();
    if ((await child.exited) || !bytes.byteLength)
      throw Error("Could not crop animal.");
    return Buffer.from(bytes).toString("base64");
  } finally {
    clearTimeout(timer);
  }
}
