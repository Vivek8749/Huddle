# Huddle

**One link guests can trust, even when plans change.**

Huddle is an AI-assisted event manager built on AWS. Each organization (a club, department or company) gets its own branded **events portal** on the shared platform, at `/<org>`, the way companies each get a careers site on Workday. Every event lives at `/<org>/<event>`, and both pages have a **helper assistant** guests can ask in plain language.

An organizer describes the event in plain language. The assistant drafts a structured event page, which the organizer reviews and publishes. Huddle then:

- generates an e-invitation and collects registrations through one shareable link;
- turns a later change ("it's too cold, move the acapella set indoors") into a reviewed update on that **same** link;
- sends each guest and crew member the notice that applies to them, and shows the organizer who has confirmed it.

Built for **Winter Hacks** (WeMakeDevs × AWS) by team **chmod 777**.

<!-- Add the demo video link and a screenshot here once recorded. -->

## What it does

| Step | Organizer | Guest / crew |
|---|---|---|
| Set up | Sets up an organization right after signing up (name, address, brand colours), or joins one with a teammate's invite link or code. Guests with an account see every event they've registered for under **My event history**. `/app` is then the organization's home: what's next, what needs doing, and every event. | Browses the portal: upcoming events, search, "Ask us anything". |
| Create | Chats with the assistant. It drafts the schedule, venues, entrances and access details. | — |
| Design | Drops in photos and short videos. The AI looks at them and builds the page: a theme (Classic, Poster, Summit, Night or Editorial), accent colour, cover and a Hinge-style gallery of photos and prompt cards. Everything can be tweaked, and a **Details** form edits the content without chatting. Headers designed in Canva or Figma can be [imported](docs/CUSTOM-DESIGN.md). | — |
| Publish | Reviews the page and publishes it as version 1. | Opens the link and sees the live page. |
| Invite | Generates an e-invitation (image with a QR code) and emails it. | Registers and notes access needs (step-free, quiet space…). |
| Change | Describes a change in the same chat. Huddle computes the exact diff. The AI drafts the notice and per-role crew instructions, and the organizer edits and approves them. | The same link now shows the new venue, highlighted, with an update banner and a spoken announcement. |
| Confirm | Watches acknowledgements arrive: guests 0 / N, crew one by one. | Guests and crew get an email, with the accessibility note only if they asked for it, and tap **Got it**. |
| Ask | — | Asks the assistant ("Is there a ramp at the new venue?"). It answers only from the published details and says so when it doesn't know. |

## Architecture

```
Browser ── CloudFront ─┬─ S3 (React app)
                       ├─ /media/* ─ S3 (event photos and videos; uploaded straight from the browser with presigned URLs)
                       └─ /api/* ─ API Gateway (HTTP API, Cognito JWT on organizer routes)
                                     └─ Lambda: API (Node.js 22)
                                          ├─ DynamoDB (single table)
                                          ├─ Lambda: AI service (Python 3.13) ── Google Gemini API (or Amazon Bedrock)
                                          ├─ Amazon Polly (spoken announcements)
                                          ├─ Amazon Rekognition (screens every upload)
                                          └─ EventBridge ─ Lambda: notifier (Node.js) ── Amazon SES
                                                                └─ SQS dead-letter queue
```

Everything is serverless and pay-per-use, so the stack costs close to nothing while idle. Details are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Repository layout

```
apps/web/            React + Vite + Tailwind front end (organizer studio and guest pages)
packages/contracts/  Shared TypeScript types, zod schemas, the event diff, and date formatting
services/api/        Node.js API and notifier Lambdas (routes → services → data/integrations)
services/ai/         Python AI service: prompts, skills and model providers (Gemini, Bedrock Converse, Anthropic, Ollama, stub)
integrations/        Figma plugin for custom page designs
infra/               AWS SAM template and deploy config
scripts/             dev, build and deploy helpers
fixtures/            Sample winter-festival event, shared by the Python and Node tests
docs/                Architecture, custom designs, demo script and hackathon write-up
```

## Run it locally (no AWS account needed)

Requires Node.js 22+ and Python 3.11+.

```bash
npm install
npm run dev          # AI stub on :8788, API on :8787, web on http://localhost:5173
```

For local AI, run `npm run dev:qwen` with Ollama serving `qwen3.5:4b`. Open
[the local Qwen app](http://127.0.0.1:5174) and create a local account. This instance uses
`.data/qwen/` so you can run it alongside the demo. See [local AI and guest questions](docs/LOCAL-AI.md).

Local mode swaps each AWS service for a stand-in:

| AWS service | Local stand-in |
|---|---|
| DynamoDB | JSON file at `.data/db.json` |
| SES | HTML emails written to `.data/outbox/` |
| EventBridge | In-process bus |
| Cognito | Single dev organizer |
| Gemini / Bedrock | Offline stub model (or Gemini with your own API key) |

To use a real model, pick a provider:

```bash
# Google Gemini: create a key at https://aistudio.google.com/apikey (details in docs/GEMINI.md)
GEMINI_API_KEY=... AI_PROVIDER=gemini npm run dev

# Amazon Bedrock with your AWS credentials
AI_PROVIDER=bedrock npm run dev
```

On Windows, run these in Git Bash (not cmd). If `npm run dev` cannot find the Python virtualenv there, start the three
processes by hand: the AI service (`services/ai`, `.venv\Scripts\python -m uvicorn dev_server:app --port 8788`), then
`npm run dev -w services/api` and `npm run dev -w apps/web`, with `AI_PROVIDER` and `GEMINI_API_KEY` set in the first.
Never commit or paste an API key; rotate it if it leaks.

Links that people share (event pages, portals, QR codes, emails) all start with `PUBLIC_BASE_URL`, which is `http://localhost:5173` by default. If you share the local app through a tunnel, set it to the tunnel's address:

```bash
PUBLIC_BASE_URL=https://your-tunnel.example npm run dev
```

On AWS, the template sets it to the CloudFront address.

### Tests

```bash
npm test             # contracts and API flow tests (vitest) plus AI service tests (pytest)
npm run typecheck
```

## Deploy to AWS

Run `npm install` first. The local check uses Node.js 22+, Python 3 with pip, and AWS SAM CLI. It downloads Python dependencies, builds the app and Lambda packages, and validates the SAM template without AWS credentials.

```bash
npm run check:deploy
```

Deploying additionally requires AWS CLI v2 and configured AWS credentials. Set `MAIL_FROM` to an SES sender address. The default region is `us-east-1`.

```bash
# AI off: every feature works with offline drafts, and nothing is billed for Amazon Bedrock
MAIL_FROM=you@example.com ALERT_EMAIL=you@example.com scripts/deploy.sh

# AI on: drafts, change notices, page design and the guest assistant use Amazon Bedrock
AI_PROVIDER=bedrock MAIL_FROM=you@example.com ALERT_EMAIL=you@example.com scripts/deploy.sh

# AI on with Google Gemini instead (no Bedrock needed): see docs/GEMINI.md
AI_PROVIDER=gemini GEMINI_API_KEY=... MAIL_FROM=you@example.com scripts/deploy.sh
```

Re-running with a different `AI_PROVIDER` switches the AI on or off in place, with no data lost. With the AI off or on Gemini, the Lambda role is denied Bedrock access. The app header shows "AI off · offline drafts" or "Google Gemini · <model>".

The deployment script runs the same local preflight, deploys `infra/template.yaml`, uploads the web app and prints the site URL. Before the demo:

1. Click the Amazon SES verification email sent to `MAIL_FROM`.
2. While the account is in the SES sandbox, verify every inbox you will send to:
   `aws sesv2 create-email-identity --email-identity guest@example.com`
3. With `AI_PROVIDER=bedrock`, check that Amazon Bedrock model access is enabled for **Amazon Nova 2 Lite** in the region. With `AI_PROVIDER=gemini`, check that `GEMINI_API_KEY` is valid and the model in `GEMINI_MODEL` exists (the app header shows "Google Gemini · model").

To remove everything, run `scripts/destroy.sh`.

### Keeping costs low

These defaults are set with a student account's promotional credits in mind:

- **Model:** Amazon Nova 2 Lite on Bedrock (`BEDROCK_MODEL_ID` switches it), or Google Gemini (`GEMINI_MODEL`, default `gemini-3.8-flash`; `gemini-3.5-flash-lite` is cheaper and faster). A turn sends roughly 3–4k input tokens and caps output at 4k.
- **AI limits:** 60 assistant calls per event per day and 20 events per organizer. Reasoning is off.
- **Infrastructure:** no always-on servers, no NAT gateway, no RDS. Lambdas run on arm64 and DynamoDB is on-demand. Logs are kept for 7 days.
- **Throttling:** API Gateway allows 25 requests per second.
- **Budget alert:** `ALERT_EMAIL` creates an AWS Budgets alert at 50% of a $10 monthly budget. It counts usage before credits, so it warns early.

### AI guards

Whatever model is used, code checks every answer: a new venue, date or time, capacity, contact email, address, entrance,
accessibility detail or guest note is kept only if the organizer wrote it. Otherwise the draft keeps the old value, says
so in its reply and asks a question. Ambiguous times ("at 7") are confirmed as AM or PM. See [docs/GEMINI.md](docs/GEMINI.md).