import { execFile } from "node:child_process";
import { promisify } from "node:util";
import sharp from "sharp";
import { sampleFilter } from "../../../../services/recognition/frame-sample";
import type { IdentityRecognition } from "./types";
const run = promisify(execFile);
type Preview = NonNullable<IdentityRecognition["matches"][number]["preview"]>;
let active = 0;

// A portrait crop may widen to fit a long animal. Never cut away part of
// the winner to force a portrait aspect ratio or amplify a tiny detection.
export function animalRegion(box: number[], width: number, height: number) {
  if (box.length !== 4 || !box.every(Number.isFinite)) return;
  const [x, y, r, b] = box;
  const left = Math.max(x, 0),
    top = Math.max(y, 0),
    right = Math.min(width, r),
    bottom = Math.min(height, b);
  const w = right - left,
    h = bottom - top;
  if (w < 48 || h < 48 || Math.max(w, h) < 110) return;
  const cropHeight = Math.min(
    height,
    Math.ceil(Math.max(h * 1.25, w * 1.35, 240)),
  );
  const cropWidth = Math.min(
    width,
    Math.ceil(Math.max(w * 1.18, cropHeight * 0.85, 180)),
  );
  return {
    left: Math.min(
      width - cropWidth,
      Math.max(0, Math.round((right + left - cropWidth) / 2)),
    ),
    top: Math.min(
      height - cropHeight,
      Math.max(0, Math.round((bottom + top - cropHeight) / 2)),
    ),
    width: cropWidth,
    height: cropHeight,
  };
}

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
    // Draw a clear outline in the contextual view or when other subjects
    // could enter the crop. Keep this annotation out of the training data.
    if (highlight || !region) {
      const [l, t, r, b] = preview.box;
      const x = Math.max(2, l - area.left),
        y = Math.max(2, t - area.top);
      const w = Math.min(area.width - 2, r - area.left) - x,
        h = Math.min(area.height - 2, b - area.top) - y;
      if (w < 3 || h < 3) return;
      const rect = `x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="none"`;
      src.composite([
        {
          input: Buffer.from(
            `<svg xmlns="http://www.w3.org/2000/svg" width="${area.width}" height="${area.height}"><rect ${rect} stroke="#092d22" stroke-width="5"/><rect ${rect} stroke="#b4ffaf" stroke-width="2.5"/></svg>`,
          ),
        },
      ]);
    }
    return src.jpeg({ quality: 90 }).toBuffer();
  } finally {
    active--;
  }
}
