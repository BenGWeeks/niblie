import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
type Camera = { name: string; streamKey: string; host?: string; uid: string };
const source =
  process.env.PETS_DEVICE_CONFIG ?? "services/bridge/devices.local.json";
const config = JSON.parse(await readFile(source, "utf8")) as {
  cameras: Camera[];
};
if (!Array.isArray(config.cameras) || !config.cameras.length)
  throw new Error(
    "Add at least one camera to your private devices.local.json file.",
  );
const streams: Record<string, string> = {};
for (const c of config.cameras) {
  if (
    !/^[A-Za-z0-9_-]{1,80}$/.test(c.streamKey) ||
    !/^[A-Za-z0-9]{20}$/.test(c.uid) ||
    (c.host && !/^(?:\d{1,3}\.){3}\d{1,3}$/.test(c.host))
  )
    throw new Error(
      "Invalid stream key, camera UID or IPv4 address. Device identifiers are not logged.",
    );
  if (streams[c.streamKey]) throw new Error("Stream keys must be unique.");
  streams[c.streamKey] =
    `petlibro://${c.host ?? ""}?uid=${encodeURIComponent(c.uid)}&quality=hd`;
}
await mkdir(".bridge/runtime", { recursive: true });
const path = resolve(".bridge/runtime/go2rtc.json");
await writeFile(
  path,
  JSON.stringify({
    api: { listen: "127.0.0.1:1984" },
    rtsp: { listen: "127.0.0.1:8554" },
    webrtc: { listen: ":8555" },
    streams,
  }),
  { mode: 0o600 },
);
console.log(
  `Starting local bridge for ${config.cameras.length} configured camera(s). API and RTSP are bound to loopback.`,
);
const child = Bun.spawn(
  [resolve(".bridge/v1.9.15-petlibro.1/go2rtc"), "-config", path],
  { stdout: "inherit", stderr: "inherit" },
);
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => child.kill(signal));
process.exit(await child.exited);
