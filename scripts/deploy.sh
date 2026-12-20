#!/usr/bin/env bash
# Build and deploy Huddle to AWS with AWS SAM, then upload the web app.
#
#   MAIL_FROM=you@example.com scripts/deploy.sh                      # AI off (no Bedrock charges)
#   AI_PROVIDER=bedrock MAIL_FROM=you@example.com scripts/deploy.sh  # AI on (Amazon Bedrock)
#   AI_PROVIDER=gemini GEMINI_API_KEY=... MAIL_FROM=you@example.com scripts/deploy.sh  # AI on (Google Gemini)
#
# Optional environment:
#   AI_PROVIDER=stub|bedrock|gemini   default stub: every feature works with offline drafts
#   ALERT_EMAIL=you@example.com       AWS Budgets alert when spend passes 50% of BUDGET_USD
#   BUDGET_USD=1                      monthly budget; the site switches itself off at half of it
#   BEDROCK_MODEL_ID=...              default us.amazon.nova-2-lite-v1:0 (cheap, AWS first-party)
#   GEMINI_API_KEY=...                required with AI_PROVIDER=gemini (Google AI Studio key)
#   GEMINI_MODEL=...                  default gemini-3.8-flash
#   GEMINI_THINKING_LEVEL=low         optional: minimal|low|medium|high (lower is faster; default low)
#   USE_CLOUDFRONT=false              if AWS hasn't verified the account for CloudFront yet
#   CREATE_SENDER_IDENTITY=false      if MAIL_FROM is already an SES identity outside this stack (checked for you)
#   STACK_NAME=huddle  AWS_REGION=us-east-1
#
# Updating a stack keeps its budget, alerts, sender, CloudFront and thinking settings unless you set them here.
#
# Needs: AWS CLI v2 and AWS SAM CLI configured with credentials, Node.js 22+, Python 3 with pip.
set -euo pipefail
cd "$(dirname "$0")/.."

: "${MAIL_FROM:?Set MAIL_FROM to the address notices are sent from (it must be verified in Amazon SES).}"
STACK_NAME="${STACK_NAME:-huddle}"
export AWS_REGION="${AWS_REGION:-us-east-1}"
MODEL_ID="${BEDROCK_MODEL_ID:-us.amazon.nova-2-lite-v1:0}"
AI_PROVIDER="${AI_PROVIDER:-stub}"
GEMINI_MODEL="${GEMINI_MODEL:-gemini-3.5-flash-lite}"
[[ "$AI_PROVIDER" == stub || "$AI_PROVIDER" == bedrock || "$AI_PROVIDER" == gemini ]] \
  || { echo "AI_PROVIDER must be 'stub', 'bedrock' or 'gemini'" >&2; exit 1; }
if [[ "$AI_PROVIDER" == gemini && -z "${GEMINI_API_KEY:-}" ]]; then
  echo "AI_PROVIDER=gemini needs GEMINI_API_KEY (create one at https://aistudio.google.com/apikey)." >&2
  exit 1
fi

command -v aws >/dev/null || { echo "Missing required tool: aws" >&2; exit 1; }

echo "▶ Checking deployment artifacts"
BEDROCK_MODEL_ID="$MODEL_ID" npm run check:deploy

aws sts get-caller-identity >/dev/null   # stop here if the credentials don't work
if ! aws cloudformation describe-stacks --stack-name "$STACK_NAME" --region "$AWS_REGION" >/dev/null 2>&1; then
  # Defaults for a new stack only.
  BUDGET_USD="${BUDGET_USD:-1}"
  if [[ -z "${CREATE_SENDER_IDENTITY:-}" ]] \
    && aws sesv2 get-email-identity --email-identity "$MAIL_FROM" --region "$AWS_REGION" >/dev/null 2>&1; then
    CREATE_SENDER_IDENTITY=false
  fi
fi

echo "▶ Deploying stack $STACK_NAME to $AWS_REGION (AI: $AI_PROVIDER)"
params=(
  "MailFrom=$MAIL_FROM"
  "AiProvider=$AI_PROVIDER"
  "ModelId=$MODEL_ID"
  "GeminiModel=$GEMINI_MODEL"
)
# SAM rejects "Name=" with nothing after it, so optional settings are passed only when set.
[[ -n "${CREATE_SENDER_IDENTITY:-}" ]] && params+=("CreateSenderIdentity=$CREATE_SENDER_IDENTITY")
[[ -n "${BUDGET_USD:-}" ]] && params+=("MonthlyBudgetUsd=$BUDGET_USD")
[[ -n "${USE_CLOUDFRONT:-}" ]] && params+=("UseCloudFront=$USE_CLOUDFRONT")
[[ -n "${GEMINI_THINKING_LEVEL:-}" ]] && params+=("GeminiThinkingLevel=$GEMINI_THINKING_LEVEL")
# Only sent for Gemini. NoEcho hides it in CloudFormation; it is still readable in the Lambda's settings.
[[ "$AI_PROVIDER" == gemini ]] && params+=("GeminiApiKey=$GEMINI_API_KEY")
[[ -n "${ALERT_EMAIL:-}" ]] && params+=("AlertEmail=$ALERT_EMAIL")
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

if [[ -n "$DISTRIBUTION" && "$DISTRIBUTION" != None ]]; then
  echo "▶ Refreshing CloudFront"
  aws cloudfront create-invalidation --distribution-id "$DISTRIBUTION" --paths "/*" >/dev/null
fi

cat <<EOF

✅ Huddle is live: $SITE_URL

Before the demo:
  • Click the verification link AWS emailed to $MAIL_FROM (Amazon SES).
  • While SES is in sandbox mode it only delivers to verified addresses. Verify each
    test guest/crew inbox:  aws sesv2 create-email-identity --email-identity guest@example.com
  • Organizers sign up from the site's "Sign in" button (Amazon Cognito).
EOF
if [[ "$AI_PROVIDER" == stub ]]; then
  cat <<EOF
  • The AI is off: drafts are offline examples and nothing is billed for Amazon Bedrock.
    To switch it on later:  AI_PROVIDER=bedrock MAIL_FROM=$MAIL_FROM scripts/deploy.sh
EOF
fi
