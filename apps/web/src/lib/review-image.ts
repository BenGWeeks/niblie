import { execFile } from "node:child_process";
import { promisify } from "node:util";
import sharp from "sharp";
import { sampleFilter } from "../../../../services/recognition/frame-sample";
import type { IdentityRecognition } from "./types";
const run = promisify(execFile);
type Preview = NonNullable<IdentityRecognition["matches"][number]["preview"]>;
let active = 0;

import { animalRegion } from "./still-review";
export { animalRegion } from "./still-review";

export async function reviewImage(
  path: string,
  duration: number,
  preview: Preview,
  crop: boolean,
  highlight = false,
) {
  if (
    active >= 2 ||
    !Number.isInteger(preview.frame) ||
    preview.frame < 0 ||
    preview.frame > 11
  )
    return;
  active++;
  try {
    const filter = sampleFilter(duration, 12, preview.phase);
    const { stdout } = await run(
      "ffmpeg",
      [
        "-v",
        "error",
        "-nostdin",
        "-threads",
        "2",
        "-i",
        path,
        "-vf",
        `${filter},select='eq(n,${preview.frame})'`,
        "-frames:v",
        "1",
        "-f",
        "image2pipe",
        ...(preview.phase === "detail" ? ["-q:v", "2"] : []),
        "-vcodec",
        "mjpeg",
        "pipe:1",
      ],
      { encoding: "buffer", timeout: 10000, maxBuffer: 4 * 1024 * 1024 },
    );
    if (!stdout.length) return;
    if (!crop && !highlight) return stdout;
    const src = sharp(stdout);
    const { width, height } = await src.metadata();
    if (
      !width ||
      !height ||
      preview.box.length !== 4 ||
      !preview.box.every(Number.isFinite)
    )
      return;
    const region = crop ? animalRegion(preview.box, width, height) : undefined;
    const area = region ?? { left: 0, top: 0, width, height };
    if (region) src.extract(region);
    // Draw only on the returned review JPEG. Inset both strokes even when
    // the detection touches the frame edge. Training sources stay untouched.
    if (highlight || !region) {
      const [l, t, r, b] = preview.box;
      const x = Math.max(4, l - area.left),
        y = Math.max(4, t - area.top);
      const w = Math.min(area.width - 4, r - area.left) - x,
        h = Math.min(area.height - 4, b - area.top) - y;
      if (w < 3 || h < 3) return;
      const rect = `x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="none"`;
      src.composite([
        {
          input: Buffer.from(
            `<svg xmlns="http://www.w3.org/2000/svg" width="${area.width}" height="${area.height}"><rect ${rect} stroke="#092d22" stroke-width="7"/><rect ${rect} stroke="#b4ffaf" stroke-width="3.5"/></svg>`,
          ),
        },
      ]);
    }
    return src.jpeg({ quality: 90 }).toBuffer();
  } finally {
    active--;
  }
}
