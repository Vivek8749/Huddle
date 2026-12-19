#!/usr/bin/env bash
# Package the Python AI service for AWS Lambda (python3.13, arm64) into build/ai.
# Wheels are fetched for the Lambda platform, so this works from any OS without Docker.
#
#   BEDROCK_MODEL_ID=anthropic.claude-haiku-5-5 scripts/build-ai.sh   # also bundles the Anthropic SDK
set -euo pipefail
cd "$(dirname "$0")/.."

SRC=services/ai
OUT=build/ai
MODEL_ID="${BEDROCK_MODEL_ID:-us.amazon.nova-2-lite-v1:0}"

rm -rf "$OUT"
mkdir -p "$OUT"

reqs=(-r "$SRC/requirements.txt")
if [[ "$MODEL_ID" == anthropic.* ]]; then
  reqs+=(-r "$SRC/requirements-anthropic.txt")
fi

python3 -m pip install --quiet --disable-pip-version-check \
  --target "$OUT" \
  --implementation cp --python-version 3.13 \
  --platform manylinux2014_aarch64 --platform manylinux_2_28_aarch64 --platform manylinux_2_34_aarch64 \
  --only-binary=:all: \
  "${reqs[@]}"

cp "$SRC/lambda_handler.py" "$OUT/"
cp -r "$SRC/huddle_ai" "$OUT/"
mkdir -p "$OUT/huddle_ai/data"
cp fixtures/winter-festival.event.json "$OUT/huddle_ai/data/sample_event.json"
cp fixtures/templates.json "$OUT/huddle_ai/data/templates.json"
find "$OUT" -name '__pycache__' -type d -prune -exec rm -rf {} +

echo "AI bundle ready: $OUT ($(du -sh "$OUT" | cut -f1))"
