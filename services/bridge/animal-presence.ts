import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
/** Private frames go only to the operator's local Ollama endpoint. No identity guess. */
export async function animalPresence(
  video: string,
  duration: number,
): Promise<{ visible: boolean; thumbnail?: Uint8Array }> {
  const endpoint = new URL(
    process.env.LOCAL_VISION_URL ?? "http://127.0.0.1:11434",
  );
  if (!["127.0.0.1", "localhost", "[::1]"].includes(endpoint.hostname))
    throw new Error(
      "Local vision must use a loopback endpoint or local SSH tunnel.",
    );
  const frameCount = 12;
  const folder = await mkdtemp(join(tmpdir(), "niblie-presence-"));
  try {
    const extraction = Bun.spawn(
      [
        "ffmpeg",
        "-hide_banner",
        "-loglevel",
        "error",
        "-nostdin",
        "-i",
        video,
        "-vf",
        `fps=1/${Math.max(0.5, duration / frameCount)},scale=640:-2`,
        "-frames:v",
        String(frameCount),
        join(folder, "frame-%02d.jpg"),
      ],
      { stdout: "ignore", stderr: "ignore" },
    );
    if (await extraction.exited)
      throw new Error("Animal detection frame extraction failed.");
    const names = (await readdir(folder))
      .filter((n) => n.endsWith(".jpg"))
      .sort();
    if (!names.length)
      throw new Error("No frames available for animal detection.");
    const images = await Promise.all(
      names.map(async (n) =>
        (await readFile(join(folder, n))).toString("base64"),
      ),
    );
    const response = await fetch(new URL("/api/chat", endpoint), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(120000),
      body: JSON.stringify({
        model: process.env.LOCAL_VISION_MODEL ?? "qwen3.5:4b",
        stream: false,
        think: false,
        format: "json",
        options: { temperature: 0, num_predict: 120, num_ctx: 16384 },
        messages: [
          {
            role: "user",
            content:
              "Inspect these camera frames. Is any real live cat, goat, dog or other animal visible in at least one frame? People, human faces, hands, human legs, empty bowls, furniture, robot vacuums, toys, shadows and reflections do not count. Return false if only humans or objects are visible. Return JSON with animalVisible boolean, frameIndex (zero-based index of the best thumbnail frame, or null when absent), and a brief reason. Choose the thumbnail by this priority: 1) a sharp, clearly visible animal FACE with eyes/head visible, preferably front or three-quarter view; 2) otherwise the clearest whole-body view. Avoid a back-only, cropped, distant or blurred view whenever a clearer face frame exists. Do not guess the identity of an animal.",
            images,
          },
        ],
      }),
    });
    if (!response.ok) throw new Error("Local animal detector unavailable.");
    const result = (await response.json()) as {
      message?: { content?: string };
    };
    const parsed = JSON.parse(result.message?.content ?? "") as {
      animalVisible?: unknown;
      frameIndex?: unknown;
    };
    if (typeof parsed.animalVisible !== "boolean")
      throw new Error("Local detector returned an invalid result.");
    if (!parsed.animalVisible) return { visible: false };
    if (
      !Number.isInteger(parsed.frameIndex) ||
      Number(parsed.frameIndex) < 0 ||
      Number(parsed.frameIndex) >= names.length
    )
      throw new Error("Detector did not select a valid animal frame.");
    return {
      visible: true,
      thumbnail: await readFile(join(folder, names[Number(parsed.frameIndex)])),
    };
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
