#!/usr/bin/env bash
# Run Huddle locally: AI service (Python), API (Node) and web app (Vite).
#
#   npm run dev                       # offline: stub AI, local JSON database, emails to .data/outbox
#   npm run dev:qwen                  # local Ollama with a separate test database on :5174
#   AI_PROVIDER=bedrock npm run dev   # real Amazon Bedrock (uses your AWS credentials and credits)
#   AI_PROVIDER=gemini GEMINI_API_KEY=... npm run dev   # Google Gemini (key from aistudio.google.com/apikey)
#
# Open http://localhost:5173
set -euo pipefail
cd "$(dirname "$0")/.."

export AI_PROVIDER="${AI_PROVIDER:-stub}"
AI_DIR=services/ai
if [ -d "$AI_DIR/.venv/Scripts" ]; then VENV_BIN=Scripts; else VENV_BIN=bin; fi
AI_PORT=8788
WEB_PORT=5173
vite_flags=()
export PORT=8787
if [[ "${1:-}" == qwen ]]; then
  export AI_PROVIDER=ollama
  AI_PORT=8798
  WEB_PORT=5174
  vite_flags=(--bypass-lock)
  export PORT=8797
  export DATA_DIR="${DATA_DIR:-$PWD/.data/qwen}"
  export PUBLIC_BASE_URL="http://127.0.0.1:$WEB_PORT"
  export AI_URL="http://127.0.0.1:$AI_PORT"
fi
if [[ "$AI_PROVIDER" == ollama ]]; then
  export OLLAMA_MODEL="${OLLAMA_MODEL:-qwen3.5:4b}"
  export AI_PROVIDER_LABEL="${AI_PROVIDER_LABEL:-Local Ollama · $OLLAMA_MODEL}"
fi

if [[ "$AI_PROVIDER" == gemini ]]; then
  : "${GEMINI_API_KEY:?Set GEMINI_API_KEY (create one at https://aistudio.google.com/apikey)}"
  export GEMINI_API_KEY GEMINI_MODEL="${GEMINI_MODEL:-gemini-3.8-flash}"
  export AI_PROVIDER_LABEL="${AI_PROVIDER_LABEL:-Google Gemini · $GEMINI_MODEL}"
fi

if [ ! -x "$AI_DIR/.venv/bin/python" ]; then
  echo "Setting up the Python virtualenv for the AI service…"
  python3 -m venv "$AI_DIR/.venv"
  "$AI_DIR/.venv/bin/pip" install -q -r "$AI_DIR/requirements-dev.txt"
fi

pids=()
cleanup() { kill "${pids[@]}" 2>/dev/null || true; }
trap cleanup EXIT INT TERM

echo "▶ AI service  (provider: $AI_PROVIDER) on :$AI_PORT"
(cd "$AI_DIR" && exec .venv/bin/python -m uvicorn dev_server:app --port "$AI_PORT" --log-level warning) &
pids+=($!)

echo "▶ API on :$PORT"
AI_PROVIDER_LABEL="${AI_PROVIDER_LABEL:-$([ "$AI_PROVIDER" = stub ] && echo 'offline stub' || echo 'Amazon Bedrock')}" \
  npm run dev -w services/api &
pids+=($!)

echo "▶ Web on :$WEB_PORT"
npm run dev -w apps/web -- --host 127.0.0.1 --port "$WEB_PORT" --strictPort "${vite_flags[@]}" &
pids+=($!)

wait -n
