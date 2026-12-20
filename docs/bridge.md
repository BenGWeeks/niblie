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

## Check a Compose deployment

When updating a stack with a local camera and recorder, run the check from
the directory containing the deployment's Compose file. Use the same Compose
project and environment for both commands.

```sh
docker compose up -d --wait
bash scripts/check-camera-deployment.sh
```

The check reads the bridge from the web service, reaches the Niblie API from
the recorder and decodes one frame from each configured recorder stream.
It discards the frames, prints no camera names and creates no moments. After
a change to the public proxy, also verify playback through the signed-in app.

If your Compose override uses `network_mode: service:web`, replacing only
`web` can leave running workers attached to its old network. Recreate the
services together with `docker compose up -d --force-recreate --wait` from
the Niblie project and rerun the check. This briefly interrupts capture.
Use the same check after a rollback.

## Remote playback

The browser first tries WebRTC. If the connection fails or frames stop
arriving, the player requests HLS video from the signed-in Niblie website.
The phone app tries HLS first. Home Assistant cameras use their own image
refresh path.

Keep the bridge and camera ports private. Forward the normal HTTPS site,
including `/api/v1/devices/`, through the reverse proxy without caching
playlists or video segments. Each request requires a valid session and
access to the camera’s household. A copied playlist URL alone cannot play
the camera.

Install FFmpeg on the web server. The provided Docker image includes it.
Niblie repackages the H.264 stream into segments that begin at keyframes.
Viewers of one camera share a short buffer in `/dev/shm` on Linux or the
system temporary directory elsewhere. The buffer closes after 30 seconds
without a playlist request. Persistent recordings have separate retention
settings.

If playback fails away from home, check that the web server can read the
bridge stream and write to the buffer directory. Then verify that the proxy
passes the signed-in session to both playlists and video segments. A working
recorder alone does not verify remote playback.

## Camera compatibility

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
before registration. A failed detection or registration leaves the recorder's
temporary file available for inspection for 24 hours. Capture stops at the
configured storage limit (default 10 GiB).

### Camera retention

In Settings → Household → Recording settings, an owner or admin can keep
camera moments for 1 to 365 days. The default is 30 days from capture.
On upgrade, installations moving to the default limit keep their existing
recordings until an administrator opts them in under Recording settings. New
captures expire normally. Changing motion sensitivity alone preserves older
moments. Existing custom retention periods continue to apply.
Reducing the limit also applies to existing moments. The web server checks on
startup and every 15 minutes while running. Each pass handles up to 1,000
expired moments. A database queue retries failed file removals.

Expiry permanently removes the registered moment, including any review,
its MP4, thumbnail and cached keyframes. It stops being a reference for
future recognition. Uploaded gallery and packaging photos are separate.
The recorder marks each capture as pending until it is discarded or registered.
If capture stops partway through, the same check removes the unregistered
video and thumbnail after 24 hours without writes. Registered moments still
follow the household setting, even if the recorder missed the acknowledgement.
Unmarked operator files, older unregistered files and external backups are
outside this policy.
The recorder and web server must share the same private recordings directory.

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

## Failed feed alerts

[Manual PLAF103 requests](local-feeding.md) also appear on Home when the feeder
reports zero portions, delivers fewer than requested or cannot confirm output.
These alerts use the recorded request time and stay visible until an owner or
admin records a physical bowl check.

On a [paired PLAF103](local-feeding.md), Niblie checks the latest Home
Assistant output event when Home or the device page refreshes, and in the
phone alert check when enabled. Manual dispensing can stay disabled. A
complete scheduled event with unequal expected and reported portions
triggers a warning, including when zero or extra portions were reported.
Niblie stores one latest verified scheduled result per feeder, with pairing
and event identifiers hashed. A newer successful scheduled result clears
the warning. A manual feed, a duplicate event or loss of contact cannot
clear it. A later event can replace one in Home Assistant before Niblie
observes it. This check cannot detect a missed feed if no report arrives.

Home and the device page display the latest failed feed reported by an enabled feeder in the active household. The newer of the local scheduled result and a dated snapshot takes precedence. Set `DEVICE_DETAILS_FILE` to the server-side device snapshot. Each feeder entry is keyed by its Niblie device ID. It needs `latestFeed.time` (HH:mm), `latestFeed.status` (failed or success) and an ISO timestamp in `capturedAt` for phone alerts. A saved snapshot can be stale. The alert reader does not contact PETLIBRO, run a feeder or check that a pet ate. Without fresh reports it cannot detect new failures.

Phone delivery is optional and off by default. Under **Notifications** choose
feeding problems and any pets or cameras to follow. Recent matches include
up to 20 saved clips from the last day, starting when you selected each pet
or camera. An AI match is a suggestion. A correction updates this list.

Leave `NIBLIE_PUSH_CONFIGURED` unset for local checks. In the mobile app,
enable **Alerts on this phone** and grant notification permission.
The phone checks the signed-in household once a minute while open and
opportunistically in the background. The operating system can defer or skip
background checks. Only events from the past hour qualify. The lock screen
shows a generic notice. Check Niblie directly for time-sensitive reports.

To use server push instead, the operator must configure Expo. This sends
a phone token and generic alert through the external Expo push service.

1. Run `bun run db:migrate` from apps/web against the intended database, through migration 0031.
2. Follow the [Expo push setup guide](https://docs.expo.dev/push-notifications/push-notifications-setup/) for the project ID, platform credentials and native build. For Android, point `GOOGLE_SERVICES_JSON` at the configuration file when building. Keep credentials out of source control.
3. On a persistent web server, set `NIBLIE_PUSH_CONFIGURED=true` and restart. Supply `EXPO_ACCESS_TOKEN` on the server if Expo push security is enabled.
4. Sign in on the rebuilt phone app, save alert settings and enable phone alerts. Allow notifications on the phone. Subscription follows the signed-in session and household.

The server checks once a minute. It skips existing reports on enrolment, stale reports and duplicates. Local reports are identified by their event time. Snapshot failures at the same scheduled hour are suppressed until the result or hour changes. Quiet hours suppress delivery. Delivery is best effort, with no retries or delivery receipt checks. Other notification preferences do not enable phone delivery for those categories.
