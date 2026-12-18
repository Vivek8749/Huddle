#!/usr/bin/env bash
# Run Huddle locally: AI service (Python), API (Node) and web app (Vite).
#
#   npm run dev                       # offline: stub AI, local JSON database, emails to .data/outbox
#   AI_PROVIDER=bedrock npm run dev   # real Amazon Bedrock (uses your AWS credentials and credits)
#
# Open http://localhost:5173
set -euo pipefail
cd "$(dirname "$0")/.."

export AI_PROVIDER="${AI_PROVIDER:-stub}"
AI_DIR=services/ai

if [ ! -x "$AI_DIR/.venv/bin/python" ]; then
  echo "Setting up the Python virtualenv for the AI service…"
  python3 -m venv "$AI_DIR/.venv"
  "$AI_DIR/.venv/bin/pip" install -q -r "$AI_DIR/requirements-dev.txt"
fi

pids=()
cleanup() { kill "${pids[@]}" 2>/dev/null || true; }
trap cleanup EXIT INT TERM

echo "▶ AI service  (provider: $AI_PROVIDER) on :8788"
(cd "$AI_DIR" && .venv/bin/uvicorn dev_server:app --port 8788 --log-level warning) &
pids+=($!)

echo "▶ API on :8787"
AI_PROVIDER_LABEL="${AI_PROVIDER_LABEL:-$([ "$AI_PROVIDER" = stub ] && echo 'offline stub' || echo 'Amazon Bedrock')}" \
  npm run dev -w services/api &
pids+=($!)

echo "▶ Web on :5173"
npm run dev -w apps/web -- --host 127.0.0.1 &
pids+=($!)

wait -n
