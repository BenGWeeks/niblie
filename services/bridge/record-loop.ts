import { readFile, readdir, stat } from "node:fs/promises";
import { resolve } from "node:path";
const config = JSON.parse(
  await readFile(
    process.env.RECORDER_CONFIG ?? "services/bridge/recorders.local.json",
    "utf8",
  ),
) as { cameras: { deviceId: string; streamKey: string }[] };
if (!Array.isArray(config.cameras) || !config.cameras.length)
  throw new Error("Configure at least one camera recorder.");
for (const c of config.cameras)
  if (
    !/^[a-f0-9-]{36}$/.test(c.deviceId) ||
    !/^[a-zA-Z0-9_-]{1,80}$/.test(c.streamKey)
  )
    throw new Error("Invalid private recorder binding.");
const dir = resolve(process.env.RECORDINGS_DIR ?? "apps/web/data/recordings"),
  limit = Number(process.env.MAX_RECORDING_BYTES ?? 10 * 1024 ** 3);
if (!Number.isFinite(limit) || limit < 1024 ** 3)
  throw new Error("Set a recording storage limit of at least 1 GiB.");
let stopping = false;
const children = new Set<ReturnType<typeof Bun.spawn>>();
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => {
    stopping = true;
    for (const child of children) child.kill("SIGINT");
  });
async function size() {
  let total = 0;
  for (const name of await readdir(dir).catch(() => [])) {
    if (!/^[a-zA-Z0-9_-]+\.(mp4|jpg)$/.test(name)) continue;
    total += (await stat(resolve(dir, name)).catch(() => null))?.size ?? 0;
  }
  return total;
}
async function record(camera: (typeof config.cameras)[number]) {
  while (!stopping) {
    if ((await size()) >= limit) {
      console.error(
        "Recording storage limit reached. Capture stopped; existing recordings have not been deleted.",
      );
      stopping = true;
      break;
    }
    const child = Bun.spawn(
      [
        "bun",
        resolve(import.meta.dir, "record.ts"),
        camera.deviceId,
        camera.streamKey,
        process.env.CLIP_SECONDS ?? "30",
      ],
      {
        env: { ...process.env, MOTION_ONLY: "true" },
        stdout: "inherit",
        stderr: "inherit",
      },
    );
    children.add(child);
    const result = await child.exited;
    children.delete(child);
    if (result && !stopping) {
      console.error("Capture unavailable; retrying in 15 seconds.");
      await Bun.sleep(15000);
    }
  }
}
await Promise.all(config.cameras.map(record));
