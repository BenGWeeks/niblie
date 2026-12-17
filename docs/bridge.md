# Local device bridge

Start with read-only camera access. The pinned community go2rtc bridge connects
to the stock PLAF203 camera protocol; it does not redirect MQTT, change feeding
schedules or install anything on the feeder.

1. Run `bun bridge:install` from the repository root. This downloads the pinned
   community release and checks its published SHA-256 checksum.
2. Copy `services/bridge/devices.example.json` to `devices.local.json` in the
   same folder. Enter the camera's 20-character UID, optional LAN IPv4 address,
   and a descriptive stream key. This file is ignored by Git.
3. Run `bun bridge:start`. Allow the host to reach the camera on UDP 32761.
   WebRTC media uses TCP/UDP 8555; the management API and RTSP remain loopback-only.
4. Set `CAMERA_BRIDGE_URL=http://127.0.0.1:1984` in the web server's local
   environment. Add a camera in the web app using the same stream key.
5. Open its camera tile. `bun bridge:inspect` reports sanitized stream status.

If the bridge is on another host, use a private authenticated network path.
Never expose the go2rtc management API, RTSP listener or camera UID publicly.
Browser playback uses an authenticated SDP exchange through the web app and
WebRTC media; it does not disclose the camera UID or LAN source URL.

The camera UID is different from the product serial number and the QR code
for buying filters. Firmware versions differ. A successful app live view is
not proof that the bridge works: verify decoded frames and simultaneous
official-app use on the actual device.

For the Android app-storage method used to recover the UID and verified camera
connection results, see [troubleshooting](TROUBLESHOOTING.md).

The fountain has no camera. Its water telemetry requires a separate MQTT or
cloud adapter; this camera bridge does not provide fountain readings. The
initial UI explicitly labels fountain telemetry as unconnected. Do not
redirect its MQTT connection just to make a status card appear online.

## Recordings

Recording a live stream locally and importing existing SD footage are distinct
operations. The service ingest endpoint accepts metadata for MP4 files already
in the private recordings directory. The camera protocol's SD implementation
is still experimental and is not bundled into this first bridge.

Community sources:
- https://github.com/tannerln7/go2rtc
- https://github.com/threethan/petlibro-local-camera
- https://github.com/aerodomigue/petlibro_granary_local_relay

Downloaded executables are not committed; the bridge remains a separately
licensed community dependency with its license files beside the binary.

## Automatic local capture

`services/bridge/record-loop.ts` records short video-only chunks, checks motion,
and can check sampled frames with a local Ollama vision model before ingest.
Set `ANIMAL_ONLY=true`, `LOCAL_VISION_URL=http://127.0.0.1:11434` and
`LOCAL_VISION_MODEL=qwen3.5:4b` to enable that filter. A loopback SSH tunnel to
the local GPU host is supported. Frames do not go to an external AI service.
Motion alone is labelled **Motion detected**; a positive presence result is
labelled **Animal detected**, without claiming an individual identity or a
scheduled feed. Six sampled frames can miss a brief visit, and the model can
make mistakes. This is not yet continuous archival capture or a calibrated
feeding detector.

Quiet chunks and chunks without detected animals are temporary and discarded
before registration. Existing registered recordings are never deleted by this
filter. Detector errors leave the clip unregistered for operator inspection.
Capture stops at the configured storage limit (default 10 GiB).

The bridge supervisor checks incoming byte counters while clients are active.
If video stops advancing for 45 seconds, it restarts its own bridge process;
it never reboots or reconfigures the feeder. The browser also checks decoded
frame progress, shows Reconnecting rather than Live during a stall, and retries
its video connection. This is independent of PETLIBRO cloud account sessions.

For mixed animal/security use, enable `CLASSIFY_ANIMALS=true` with
`ANIMAL_ONLY=false`. Movement clips are retained even when the presence filter
finds no animal. Human No animals labels remain separate from model outputs.

Household recording settings expose Low/Medium/High motion sensitivity to
owners and admins. The recorder reads the authenticated bridge settings endpoint
for each chunk: Low requires three changed frames above scene score 0.025,
Medium two above 0.008, High two above 0.003. If settings are unavailable the
worker uses its local threshold (default 0.025) and three frames, with a warning.
This is a scene-change filter, so low sensitivity can miss subtle animal motion.
The setting affects future chunks and does not relabel existing moments.

The moment dialog provides six timestamped sampled frames, generated locally
on demand by FFmpeg behind the same household authentication as video playback.
Clicking a frame seeks and pauses the video. These are uniformly sampled visual
navigation points, not model-detected eating/start/end events. Extraction is
limited to two concurrent jobs with a 15-second timeout and private caching.
An AI badge means animal presence was detected, not that identity is known.
Human identity/no-animal corrections take precedence over that badge.
