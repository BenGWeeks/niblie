const base = process.env.CAMERA_BRIDGE_URL ?? "http://127.0.0.1:1984";
const response = await fetch(new URL("/api/streams", base), {
  signal: AbortSignal.timeout(5000),
  headers: process.env.CAMERA_BRIDGE_TOKEN
    ? { Authorization: `Bearer ${process.env.CAMERA_BRIDGE_TOKEN}` }
    : {},
});
if (!response.ok)
  throw new Error(`Bridge inspection failed (${response.status}).`);
const streams = (await response.json()) as Record<
  string,
  { producers?: { medias?: string[] }[]; consumers?: unknown[] }
>;
for (const [key, stream] of Object.entries(streams))
  console.log(
    JSON.stringify({
      stream: key,
      producers: stream.producers?.length ?? 0,
      consumers: stream.consumers?.length ?? 0,
      media: stream.producers?.flatMap((p) => p.medias ?? []) ?? [],
    }),
  );
console.log(
  "Producer counts describe active streams, not the device's power or Wi-Fi status. No device identifiers or source URLs are printed.",
);
