#!/usr/bin/env bash
# Stand in for Docker in CI. No daemon or household configuration is used.
set -euo pipefail
cd "$(dirname "$0")/.."

docker() {
  case "$1 $2" in
    "compose config") printf '%s\n' web camera recorder identity recognition vision ;;
    "compose ps")
      if [[ "$SCENARIO" == stopped && "${!#}" == recorder ]]; then return 0; fi
      echo "${!#}"
      ;;
    "inspect --type")
      if [[ "$5" == '{{.Id}}' ]]; then
        echo "${!#}"
      elif [[ "$SCENARIO" == host ]]; then
        echo host
      elif [[ "$SCENARIO" == stale && "${!#}" == identity ]]; then
        echo container:old
      else
        echo container:web
      fi
      ;;
    "compose exec")
      echo "private-stream-name"
      [[ "$SCENARIO" != "$4" ]]
      ;;
    *) return 1 ;;
  esac
}
export -f docker

check_result() {
  local output code=0
  output=$(SCENARIO="$1" bash ./check-camera-deployment.sh 2>&1) || code=$?
  if [[ "$code" != "$2" || "$output" != *"$3"* || "$output" == *private-stream-name* ]]; then
    echo "Unexpected camera deployment result for $1." >&2
    exit 1
  fi
}

check_result host 0 "decoding passed"
check_result shared 0 "decoding passed"
check_result stale 1 "different network owner"
check_result stopped 1 "running recorder"
check_result web 1 "private camera bridge"
check_result recorder 1 "configured video streams"
echo "Camera deployment regression checks passed."
