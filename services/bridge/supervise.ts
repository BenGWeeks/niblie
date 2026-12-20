import { resolve } from "node:path";
const binary =
  process.env.GO2RTC_BINARY ?? resolve(".bridge/v1.9.15-petlibro.1/go2rtc");
const config =
  process.env.GO2RTC_CONFIG ?? resolve(".bridge/runtime/go2rtc.json");
const base = process.env.CAMERA_BRIDGE_URL ?? "http://127.0.0.1:1984";
let stopping = false,
  child: ReturnType<typeof Bun.spawn> | undefined;
for (const signal of ["SIGTERM", "SIGINT"] as const)
  process.on(signal, () => {
    stopping = true;
    child?.kill(signal);
  });
while (!stopping) {
  child = Bun.spawn([binary, "-config", config], {
    stdout: "inherit",
    stderr: "inherit",
  });
  const progress = new Map<string, { bytes: number; at: number }>();
  let checking = false,
    misses = 0;
  const watch = setInterval(async () => {
    if (stopping || checking) return;
    checking = true;
    try {
      const response = await fetch(new URL("/api/streams", base), {
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw new Error("Bridge unavailable");
      const streams = (await response.json()) as Record<
        string,
        {
          consumers?: unknown[];
          producers?: { receivers?: { bytes?: number }[] }[];
        }
      >;
      misses = 0;
      for (const [name, stream] of Object.entries(streams)) {
        const bytes = (stream.producers ?? [])
          .flatMap((p) => p.receivers ?? [])
          .reduce((n, r) => n + (r.bytes ?? 0), 0);
        const previous = progress.get(name);
        if (
          !stream.consumers?.length ||
          !previous ||
          bytes !== previous.bytes
        ) {
          progress.set(name, { bytes, at: Date.now() });
          continue;
        }
        if (Date.now() - previous.at > 45000) {
          console.error(
            "Camera video stopped advancing. Reconnecting the local bridge; no device settings changed.",
          );
          child?.kill("SIGTERM");
          break;
        }
      }
    } catch {
      if (++misses >= 3) {
        console.error(
          "Camera bridge health check failed. Restarting its local process.",
        );
        child?.kill("SIGTERM");
      }
    } finally {
      checking = false;
    }
  }, 10000);
  await child.exited;
  clearInterval(watch);
  if (!stopping) await Bun.sleep(5000);
}
