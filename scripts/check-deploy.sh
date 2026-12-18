#!/usr/bin/env bash
# Build and locally validate all deployment artifacts. Does not contact AWS services.
set -euo pipefail
cd "$(dirname "$0")/.."

for tool in sam node npm python3; do
  command -v "$tool" >/dev/null || { echo "Missing required tool: $tool" >&2; exit 1; }
done

echo "▶ Building API and notifier (Node.js)"
npm run build -w services/api

echo "▶ Building AI service (Python 3.13 / arm64)"
bash scripts/build-ai.sh

echo "▶ Building web app"
npm run build -w apps/web

for artifact in \
  services/api/dist/api/index.mjs \
  services/api/dist/notifier/index.mjs \
  build/ai/lambda_handler.py \
  build/ai/huddle_ai/service.py \
  apps/web/dist/index.html; do
  [[ -s "$artifact" ]] || { echo "Missing deployment artifact: $artifact" >&2; exit 1; }
done

# SAM validation is local; disable telemetry and AWS instance metadata lookup.
AWS_EC2_METADATA_DISABLED=true SAM_CLI_TELEMETRY=0 \
  sam validate --lint --template-file infra/template.yaml
