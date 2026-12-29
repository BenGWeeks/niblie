# PETLIBRO troubleshooting

## Finding the camera UID from the Android app

The camera bridge needs a **20-character camera UID**. This differs from the
feeder's printed serial number. Product labels, app-download QR codes and
replacement-filter QR codes may not contain it.

On the Pixel inspected during setup, the PETLIBRO Android app
(`com.designlibro.petlibro`, version 1.9.90) stored readable camera diagnostic
logs in its external app storage. These logs contained the UID used by the
camera SDK. The current application log also contained a `cameraId` field whose
value matched that UID. This located the identifier; it does **not**, on its own,
prove the bridge can connect or receive video.

### Read-only inspection over USB

Use an authorized ADB connection and explicitly select the intended phone.
Replace `PIXEL_SERIAL` below with the serial shown by `adb devices -l`.

```sh
adb devices -l
adb -s PIXEL_SERIAL shell ls -la /sdcard/Android/data/com.designlibro.petlibro/files
```

Relevant locations observed on this app version:

| Location under `files/`               | Useful information                                                                        |
| ------------------------------------- | ----------------------------------------------------------------------------------------- |
| `Temp/IOTC.txt` and `Temp/IOTC.txt.1` | Camera connection messages containing `UID[...]`; sometimes a previously used LAN address |
| `Temp/IOTCamera.txt`                  | Camera SDK diagnostics                                                                    |
| `logger/<date-and-time>.log`          | Application requests and responses, including device-list metadata and `cameraId`         |

Open the feeder's live camera in the standard app if fresh connection logs are
needed. Copy only the relevant files into a private directory outside the repo:

```sh
mkdir -p /tmp/petlibro-diagnostics
chmod 700 /tmp/petlibro-diagnostics
adb -s PIXEL_SERIAL pull /sdcard/Android/data/com.designlibro.petlibro/files/Temp /tmp/petlibro-diagnostics/Temp
```

Inspect locally for `UID[` and `cameraId`. Confirm the identifier belongs to the
camera feeder by checking its device-list entry and matching camera connection
logs. A historical IP address may be stale after Wi-Fi changes; verify it using
the bridge resolver before using it.

### Verified result on 17 December 2026

The UID extracted from the camera SDK log matched `cameraId` in the current app
device list. The bridge resolver then received a matching response on the LAN.
With that UID and the resolved address in private local configuration, the
stock-firmware camera returned a fresh **1920×1080 JPEG** through
`/api/frame.jpeg?src=granary` (HTTP 200). The frame was visually inspected.
An RTSP capture also produced a playable-container H.264 MP4 containing 109
frames at 1920×1080 over approximately 4.36 seconds, confirmed with `ffprobe`.
No firmware, MQTT routing, feeding schedules or dispensing settings were changed.

This confirms local camera access through the bridge. Browser/mobile playback,
Home Assistant integration, SD-card video retrieval and simultaneous viewing
with the official app still require their own end-to-end checks.

Keep the UID in the ignored `services/bridge/devices.local.json` configuration.
See [bridge setup](bridge.md) for starting and inspecting the bridge. Successful
discovery must be followed by a real snapshot or stream test before reporting
the camera as connected.

### Android storage restrictions

`adb shell run-as com.designlibro.petlibro` returned **package not debuggable**.
The private app database and preferences were therefore inaccessible through
that method. External app logs were readable without rooting the phone or
changing firmware. Storage layout, logging and access may differ on other app
and Android versions.

Do not clear app storage, uninstall the app, reset the feeder or change firmware
to retrieve the UID. These actions are unnecessary for the method above and may
disrupt the existing setup.

### Protect diagnostic data

Raw logs may contain account metadata, device identifiers, addresses and other
sensitive values. Do not commit logs, photographs, actual UIDs, authentication
tokens or populated local configuration. Avoid pasting raw request/response
logs into issues or documentation; share redacted findings instead.

## Fountain versus camera feeder

The camera bridge handles the camera feeder's video protocol. Finding a camera
UID does not connect the water fountain. Fountain telemetry and controls need a
separate supported integration and their own validation.

## PETLIBRO app says another session signed in

The experimental cloud worker used the mobile-app login endpoint. A session
expired during testing, and its automatic re-login could invalidate the phone's
session. The worker was stopped after the user reported repeated sign-outs.
The phone log also contained repeated session-expired responses (code 1009).

Cloud login is now disabled by default. The worker requires explicit
`PETLIBRO_ALLOW_LOGIN=true` and stops on session expiry rather than signing in
again. Keep it stopped while using the owner's phone account. A separately
shared account or another verified session strategy needs testing before cloud
polling can safely resume. Even the first worker login can invalidate a session;
the opt-in alone does not solve account coexistence.

Existing water readings will become stale. Local camera playback uses a separate
protocol and can continue without cloud polling. Do not reset devices or change
feeding schedules to address account sign-outs.

## Diagnose a rejected sign-in

By default Niblie omits attempted addresses. To troubleshoot an autofill problem,
set `NIBLIE_LOG_FAILED_SIGNINS=true` on the web service and restart it.
When email and password sign-in fails with invalid credentials, the private
server log will include a `sign_in_rejected` event and the submitted email.
This does not change the message shown to the person signing in.
Successful requests, authenticator challenges and malformed addresses are
excluded. Passwords, codes, session data and request bodies are never included
in this diagnostic. Someone can still type sensitive text shaped like an email
in the address field. Limit log access, use a short retention period and turn
the option off after testing. Earlier attempts cannot be recovered.
