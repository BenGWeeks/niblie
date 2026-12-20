import { randomUUID } from "node:crypto";
import { rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

// Only the recorder creates these markers. An arbitrary unregistered MP4 in
// the same directory may be an operator's own file.
export const pendingCaptureMarker =
  /^\.niblie-([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\.pending$/;

export async function beginCapture(dir: string) {
  const id = randomUUID();
  const marker = resolve(dir, `.niblie-${id}.pending`);
  await writeFile(marker, "", { flag: "wx", mode: 0o600 });
  return {
    filename: id + ".mp4",
    finish: () =>
      rm(marker, { force: true }).catch(() => {
        console.warn("The retention check will retry capture marker cleanup.");
      }),
  };
}
