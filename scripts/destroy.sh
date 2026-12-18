#!/usr/bin/env bash
# Remove the Huddle stack and everything in it (data included), so nothing keeps billing.
#
#   STACK_NAME=huddle scripts/destroy.sh
set -euo pipefail

STACK_NAME="${STACK_NAME:-huddle}"
export AWS_REGION="${AWS_REGION:-us-east-1}"

output() {
  aws cloudformation describe-stacks --stack-name "$STACK_NAME" --region "$AWS_REGION" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text 2>/dev/null || true
}
BUCKETS=("$(output WebBucketName)" "$(output MediaBucketName)")

read -r -p "Delete stack '$STACK_NAME' in $AWS_REGION, including all events, registrations, photos and videos? [y/N] " answer
[[ "$answer" == [yY] ]] || { echo "Cancelled."; exit 0; }

for BUCKET in "${BUCKETS[@]}"; do
  if [[ -n "$BUCKET" && "$BUCKET" != "None" ]]; then
    echo "▶ Emptying s3://$BUCKET"
    aws s3 rm "s3://$BUCKET" --recursive
  fi
done

sam delete --stack-name "$STACK_NAME" --region "$AWS_REGION" --no-prompts
echo "Deleted $STACK_NAME."
