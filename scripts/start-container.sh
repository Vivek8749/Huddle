#!/usr/bin/env bash
# Entry point of the single-container image (see Dockerfile). Stops if either service does.
set -euo pipefail

# Render sets RENDER_EXTERNAL_URL to the site's public address. Shared links are built from it.
export PUBLIC_BASE_URL="${PUBLIC_BASE_URL:-${RENDER_EXTERNAL_URL:-http://localhost:$PORT}}"

(cd services/ai && exec python -m uvicorn dev_server:app --host 127.0.0.1 --port 8788 --log-level warning) &
node server/index.mjs &
trap 'kill $(jobs -p) 2>/dev/null' EXIT
trap 'exit 0' TERM INT
wait -n
