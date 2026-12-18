#!/usr/bin/env bash
# Build and deploy Huddle to AWS with AWS SAM, then upload the web app.
#
#   MAIL_FROM=you@example.com scripts/deploy.sh
#
# Optional environment:
#   ALERT_EMAIL=you@example.com       AWS Budgets alert when spend passes 50% of BUDGET_USD
#   BUDGET_USD=10
#   BEDROCK_MODEL_ID=...              default us.amazon.nova-2-lite-v1:0 (cheap, AWS first-party)
#   CREATE_SENDER_IDENTITY=false      if MAIL_FROM is already an SES identity outside this stack
#   STACK_NAME=huddle  AWS_REGION=us-east-1
#
# Needs: AWS CLI v2 and AWS SAM CLI configured with credentials, Node.js 22+, Python 3 with pip.
set -euo pipefail
cd "$(dirname "$0")/.."

: "${MAIL_FROM:?Set MAIL_FROM to the address notices are sent from (it must be verified in Amazon SES).}"
STACK_NAME="${STACK_NAME:-huddle}"
export AWS_REGION="${AWS_REGION:-us-east-1}"
MODEL_ID="${BEDROCK_MODEL_ID:-us.amazon.nova-2-lite-v1:0}"

for tool in aws sam node npm python3; do
  command -v "$tool" >/dev/null || { echo "Missing required tool: $tool" >&2; exit 1; }
done

echo "▶ Building API and notifier (Node.js)"
npm run build -w services/api

echo "▶ Building AI service (Python)"
BEDROCK_MODEL_ID="$MODEL_ID" bash scripts/build-ai.sh

echo "▶ Building web app"
npm run build -w apps/web

echo "▶ Deploying stack $STACK_NAME to $AWS_REGION"
params=(
  "MailFrom=$MAIL_FROM"
  "ModelId=$MODEL_ID"
  "CreateSenderIdentity=${CREATE_SENDER_IDENTITY:-true}"
  "MonthlyBudgetUsd=${BUDGET_USD:-10}"
)
[[ -n "${ALERT_EMAIL:-}" ]] && params+=("AlertEmail=$ALERT_EMAIL")
# The app header shows the template's AiProviderLabel; change it there if you switch models.
sam deploy \
  --template-file infra/template.yaml \
  --config-file "$PWD/infra/samconfig.toml" \
  --stack-name "$STACK_NAME" \
  --region "$AWS_REGION" \
  --parameter-overrides "${params[@]}"

output() {
  aws cloudformation describe-stacks --stack-name "$STACK_NAME" --region "$AWS_REGION" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}
BUCKET="$(output WebBucketName)"
DISTRIBUTION="$(output DistributionId)"
SITE_URL="$(output SiteUrl)"

echo "▶ Uploading web app to s3://$BUCKET"
# Hashed assets never change; everything else is revalidated on each visit.
aws s3 sync apps/web/dist/assets "s3://$BUCKET/assets" --delete \
  --cache-control "public, max-age=31536000, immutable"
aws s3 sync apps/web/dist "s3://$BUCKET" --delete --exclude "assets/*" \
  --cache-control "no-cache"

echo "▶ Refreshing CloudFront"
aws cloudfront create-invalidation --distribution-id "$DISTRIBUTION" --paths "/*" >/dev/null

cat <<EOF

✅ Huddle is live: $SITE_URL

Before the demo:
  • Click the verification link AWS emailed to $MAIL_FROM (Amazon SES).
  • While SES is in sandbox mode it only delivers to verified addresses. Verify each
    test guest/crew inbox:  aws sesv2 create-email-identity --email-identity guest@example.com
  • Organizers sign up from the site's "Sign in" button (Amazon Cognito).
EOF
