#!/usr/bin/env bash
# Run from the deployment's Compose directory after startup or rollback.
set -euo pipefail

fail() {
  echo "$1" >&2
  exit 1
}

running_container() {
  local id
  id=$(docker compose ps --status running -q "$1")
  [[ -n "$id" && "$id" != *$'\n'* ]] || fail "Expected one running $1 container."
  docker inspect --type container --format '{{.Id}}' "$id"
}

web=$(running_container web)
services=$(docker compose config --services)
for service in camera recorder identity recognition vision; do
  case "$service" in
    camera|recorder) ;;
    *) grep -Fxq "$service" <<<"$services" || continue ;;
  esac
  worker=$(running_container "$service")
  network=$(docker inspect --type container --format '{{.HostConfig.NetworkMode}}' "$worker")
  # Shared-network containers can stay running after their old web network disappears.
  if [[ "$network" == container:* && "$network" != "container:$web" ]]; then
    fail "The $service container is attached to a different network owner. Recreate the shared services with web."
  fi
done

# Suppress the stream listing, including the operator's chosen camera names.
docker compose exec -T web bun /app/services/bridge/inspect.ts </dev/null >/dev/null 2>&1 ||
  fail "The web service cannot read the private camera bridge."

docker compose exec -T recorder bun -e '
  import { spawnSync } from "node:child_process";
  const env = process.env;
  const health = new URL("/api/health", env.NIBLIE_API_URL ?? env.PETS_API_URL ?? "http://localhost:3000");
  const response = await fetch(health, { redirect: "error", signal: AbortSignal.timeout(5000) });
  if (!response.ok || (await response.json()).app !== "Niblie") process.exit(1);
  const { cameras } = await Bun.file(env.RECORDER_CONFIG ?? "/config/recorders.local.json").json();
  if (!Array.isArray(cameras) || !cameras.length) process.exit(1);
  const base = env.CAMERA_RTSP_BASE ?? "rtsp://127.0.0.1:8554";
  for (const { streamKey } of cameras) {
    if (typeof streamKey !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(streamKey)) process.exit(1);
    const { status, stdout } = spawnSync("ffmpeg", [
      "-nostdin", "-loglevel", "error", "-rtsp_transport", "tcp", "-i", base + "/" + streamKey,
      "-map", "0:v:0", "-an", "-frames:v", "1", "-f", "framecrc", "pipe:1",
    ], { timeout: 20000, killSignal: "SIGKILL", encoding: "utf8" });
    if (status !== 0 || !/^0,\s*-?\d/m.test(stdout)) process.exit(1);
  }
' </dev/null >/dev/null 2>&1 || fail "Check the recorder’s connection to the Niblie API and the configured video streams."

[[ "$(running_container web)" == "$web" ]] || fail "The web container changed during verification."
echo "Camera workers, API access and live frame decoding passed."
