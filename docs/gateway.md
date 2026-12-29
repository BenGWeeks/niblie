# Run a Niblie gateway at home

The **gateway** is the Niblie web server. One household can use it from a browser and phones. The server stores accounts, pet profiles and recordings. You can start without Home Assistant, Frigate or PETLIBRO.

## 1. Prepare a private host

Use a Linux host with Git, Docker Compose v2, OpenSSL, persistent storage and an HTTPS reverse proxy. The supplied [Compose file](../compose.yml) uses host networking. Restrict TCP port 3100 to the proxy, including on IPv6, before starting. Choose an HTTPS hostname that your phone can reach and a certificate it trusts. Route that hostname to port 3100 on the host. Preserve the original Host and forwarded HTTPS scheme. A VPN can provide remote access. Keep camera endpoints, worker ports and Home Assistant private.

Clone the [release](https://github.com/BenGWeeks/niblie/releases/tag/v1.0.0-rc.14) into a new directory. Existing installations should first back up their data and configuration and retain their existing secrets.

```sh
git clone --branch v1.0.0-rc.14 https://github.com/BenGWeeks/niblie.git
cd niblie
mkdir -p config data/recordings
```

The following setup is for **a new empty installation**. Run it from the repository root. Replace the example origin with your own HTTPS origin, without a path or trailing slash.

```sh
(
  set -euC
  umask 077
  origin=https://niblie.example.org
  auth=$(openssl rand -hex 32)
  ingest=$(openssl rand -hex 32)
  printf '%s\n' "BETTER_AUTH_URL=$origin" "APP_PUBLIC_URL=$origin" \
    "BETTER_AUTH_SECRET=$auth" "BRIDGE_INGEST_TOKEN=$ingest" > .env.runtime
)
```

Stop if the file already exists or generation fails. Keep this file private and back it up with the data directory. Losing the authentication secret also breaks saved Home Assistant credentials.

## 2. Start the web service and create the owner

```sh
docker compose build web
docker compose run --rm --no-deps --user root --entrypoint chown web node:node /data /data/recordings
docker compose up -d web
docker compose logs --tail 30 web
```

The one-off command grants the image’s node user ownership of the two new directories. Keep operator configuration outside Git. Only files ending in `.local.json` are ignored by default in the config directory.

Wait for migrations and startup. Check for write permission errors if the service keeps restarting. Create the first owner once, replacing the example values. Enter a password when prompted.

```sh
docker compose exec web bun run setup:owner "Your name" "owner@example.org" "Home"
```

Open the HTTPS address, sign in, enrol your authenticator and save the recovery codes. On the phone, enter the same address at **Your Niblie server**, tap **Connect** and sign in. The phone connects to Niblie. Home Assistant credentials stay on the gateway. For other people, use [family invitations](../README.md#inviting-family-members).

## 3. Add a Home Assistant camera if you have one

1. Verify the camera shows a current image in Home Assistant. For Frigate, first expose the camera through Home Assistant and check that it has a working camera entity. Niblie has no direct Frigate connector or archive import.
2. Create a long-lived access token for a dedicated Home Assistant account with access to the camera. As a Niblie owner or admin, open **Settings → Household → Home Assistant**, enter the Home Assistant origin reachable from the gateway and supply the token.
3. Select **Choose cameras** or **Devices → Add device → Home Assistant**. Add one camera and confirm the preview updates. If it fails, check reachability and permissions from the server. Battery cameras may wake for frequent snapshots.

## 4. Enable recording separately

A working preview does not start a recorder. Use **Live only** until the household agrees to capture. For automatic animal sightings, follow [local recognition setup](recognition.md#run-locally). The web container alone does not run the recognition worker.

- On the same host, install Bun, FFmpeg and the recognition dependencies. Configure the local recognition service and worker with a shared private RECOGNITION_TOKEN as described in that guide.
- Give the worker the gateway's BRIDGE_INGEST_TOKEN from the private environment, set NIBLIE_API_URL to the loopback HTTP origin on port 3100, and set RECORDINGS_DIR to the absolute host path of data/recordings. The worker and web service need access to the same files. Run the worker with the same numeric user ID as the web service (check with `docker compose exec web id -u`) or grant both users read/write access. The gateway resolves filenames under /data/recordings inside the container. Keep the worker running under a supervisor.
- For a Home Assistant-only installation, leave RECORDER_CONFIG unset and omit the local recorder JSON. Set RECOGNITION_URL to the private inference endpoint and configure LOCAL_VISION_URL and LOCAL_VISION_MODEL for appearance checks. You can skip the PETLIBRO bridge.
- Edit one camera and enable **Save animal sightings**. Allow time for activity, then check **Today** and play a new moment. Compatible streams yield silent clips. Other cameras can produce sampled previews. If the preview works but moments never arrive, check the worker, FFmpeg, shared folder permissions and clocks. Review [camera options and limitations](home-assistant.md#animal-sightings) and choose a retention period appropriate for your disk.

## 5. Choose a feeder only if needed

- [PLAF203 camera bridge](bridge.md) provides read-only camera access. It is separate from the Home Assistant camera setup. The standalone guide uses port 1984. The Compose web service expects its private bridge on port 1985. Match the bridge listener and CAMERA_BRIDGE_URL before testing.
- [PLAF103 manual feeding pilot](local-feeding.md) is camera-free and requires additional Home Assistant configuration. Dispensing is off by default. Connecting a camera does not enable it.
