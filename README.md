# Huddle

**One link guests can trust, even when plans change.**

Huddle is an AI-assisted event manager built on AWS. Each organization (a club, department or company) gets its own branded **events portal** on the shared platform, at `/<org>`, the way companies each get a careers site on Workday. Every event lives at `/<org>/<event>`, and both pages have a **helper assistant** guests can ask in plain language.

An organizer describes the event in plain language. The assistant drafts a structured event page, which the organizer reviews and publishes. Huddle then:

- generates an e-invitation and collects registrations through one shareable link;
- turns a later change ("it's too cold, move the acapella set indoors") into a reviewed update on that **same** link;
- sends each guest and crew member the notice that applies to them, and shows the organizer who has confirmed it;
- answers guest questions from the published event information and lets guests request a human reply when information is missing.

Built for **Winter Hacks** (WeMakeDevs × AWS) by team **chmod 777**.

<!-- Add the demo video link and a screenshot here once recorded. -->

## What it does

| Step | Organizer | Guest / crew |
|---|---|---|
| Set up | Sets up an organization right after signing up (name, address, brand colours), or joins one with a teammate's invite link or code. `/app` is then the organization's home, showing what's next, what needs doing and every event. | Browses upcoming events, searches the portal and uses "Ask us anything". Signed-in guests and crew can find their registered or staffed events under **My event history**. |
| Create | Chats with the assistant. It drafts the schedule, venues, entrances and access details. | — |
| Design | Drops in photos and short videos. The AI looks at them and builds the page: a theme (Classic, Poster, Summit, Night or Editorial), accent colour, cover and a Hinge-style gallery of photos and prompt cards. Everything can be tweaked, and a **Details** form edits the content without chatting. Headers designed in Canva or Figma can be [imported](docs/CUSTOM-DESIGN.md). | — |
| Publish | Reviews the page and publishes it as version 1. | Opens the link and sees the live page. |
| Invite | Generates an e-invitation (image with a QR code) and emails it. | Registers and notes access needs (step-free, quiet space…). |
| Change | Describes a change in the same chat. Huddle computes the exact diff and records saved event-detail edits in **Change history**. The AI drafts the notice and per-role crew instructions, which the organizer reviews before publishing. | The same link now shows the new venue, highlighted, with an update banner and a spoken announcement. |
| Confirm | Watches acknowledgements arrive: guests 0 / N, crew one by one. | Guests and crew get an email, with the accessibility note only if they asked for it, and tap **Got it**. |
| Ask | Answers forwarded guest questions in the Questions inbox. Event volunteers can also reply through their authorized crew inbox links. | Asks the assistant ("Is there a ramp at the new venue?"). When the information is missing, the guest can choose **Send to organizer** and receive the team's reply in the chat. |

## How the AI works

### Creating and editing events

An organizer can describe a conference, festival or other event in natural language. The Node.js API passes the request, existing draft and recent conversation to the Python AI service. The model returns structured event details, which are validated before they are saved.

The assistant can update schedules, venues, registration settings and guest notes. Huddle computes the differences in code and records saved AI and manual edits in the change history. The organizer reviews the draft and publishes it when ready. The guest URL continues to display the latest published version.

The same AI service also generates invitation copy, notification wording, accessibility notes, instructions for crew roles and page designs based on uploaded photos and video thumbnails.

### Guest questions and human support

The API retrieves the relevant published event details, latest updates, registration availability and organization profile. The model receives this information as context for answering the guest's question. Huddle uses its existing event database for this grounding.

```mermaid
flowchart TD
    Q["Guest asks a question"] --> K["Retrieve published event information"]
    K --> AI["AI processes the question"]
    AI --> A{"Information available?"}
    A -->|Yes| R["Answer in guest chat"]
    A -->|No| C{"Guest chooses to forward?"}
    C -->|Yes| I["Organizer or authorized volunteer inbox"]
    C -->|No| E["Question stays in the chat"]
    I --> H["Team member replies"]
    H --> R
```

Only the question the guest approves is forwarded. The first human reply closes the question, and the guest receives it through a private receipt. Replies stay private unless the team separately adds the information to the published event.

### Local and cloud AI

| Component | Local development | AWS deployment |
|---|---|---|
| Model | Qwen 3.5 4B | Amazon Nova 2 Lite by default |
| Model provider | Ollama | Amazon Bedrock |
| AI service | Python / FastAPI | Python 3.13 Lambda |
| Event editing | Validated field-level edit actions | Validated structured event updates |
| Guest answers | Published event context with supporting-quote validation | Published event context and an answered/unknown response |
| Storage | Local JSON files | Amazon DynamoDB |

Both providers use the same application-level AI interface. The field-level edit plan and extra supporting-quote validation currently run in Ollama mode. Bedrock uses the Converse API's structured tool-output workflow. The configured Bedrock model can be changed through deployment settings. See [local AI testing](docs/LOCAL-AI.md).

## Technology stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, React Router |
| Styling and animation | Tailwind CSS 4, CSS, GSAP |
| Frontend build | Vite |
| Backend | Node.js 22, TypeScript, REST API |
| AI service | Python, Pydantic, FastAPI (local), Boto3 (Bedrock) |
| Large language models | Qwen 3.5 4B via Ollama, Amazon Nova 2 Lite via Bedrock |
| Database | Amazon DynamoDB, local JSON storage for development |
| Authentication | Amazon Cognito with OAuth authorization code flow and PKCE |
| Data contracts | Shared TypeScript types, Zod and Pydantic schemas |
| Design integrations | Canva and Figma header imports |
| Infrastructure | AWS SAM, AWS CloudFormation, AWS SDK for JavaScript v3 |
| Testing | Vitest and Pytest |

The npm-workspace monorepo contains the web app, Node API, Python AI service and shared contracts. The TypeScript and Python schemas describe the same event data, so AI responses can be validated across services.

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

The AWS architecture uses serverless functions, managed services and usage-based billing to keep idle infrastructure costs low. Details are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

### AWS services and their purpose

| AWS service | Integration in Huddle |
|---|---|
| Amazon Bedrock | Generates event drafts, edits, guest answers, invitation copy, change notices and media-informed page designs. |
| AWS Lambda | Runs three functions for the Node.js REST API, Python AI service and background notifier. |
| Amazon API Gateway | Routes API requests to Lambda, validates Cognito JWTs on protected routes and throttles traffic. |
| Amazon DynamoDB | Stores organizations, memberships, drafts, published event versions, registrations, crew, conversations, change history, guest questions and delivery acknowledgements. |
| Amazon S3 | Hosts the built React frontend in a private web bucket and uploaded photos and videos in a separate media bucket. Browsers upload media using presigned URLs. |
| Amazon CloudFront | Serves the frontend, media and API through one HTTPS address. A CloudFront Function supports React's client-side routes. |
| Amazon Cognito | Manages account registration, sign-in, email verification and tokens. The backend checks organization membership when accessing protected event data. |
| Amazon EventBridge | Triggers the notifier when events are updated or invitations are requested, independently of the organizer's API request. |
| Amazon SES | Sends e-invitations, change notices and role-specific crew instructions. |
| Amazon Polly | Converts the latest event announcement into speech for guests. |
| Amazon Rekognition | Checks uploaded media thumbnails for inappropriate content. |
| Amazon SQS | Provides a dead-letter queue for EventBridge deliveries that fail after retries. |
| Amazon CloudWatch | Stores logs for all three Lambda functions with seven-day retention. |
| AWS IAM | Grants the Lambda functions permissions to access their required AWS resources. |
| AWS Budgets | Provides optional monthly spending alerts. |
| AWS SAM / CloudFormation | Defines and provisions the infrastructure from the repository's [SAM template](infra/template.yaml). |

### Example workflow on AWS

A college festival needs to move a performance indoors because of rain.

1. The organizer describes the venue change in the assistant. The Node API invokes the Python Lambda, which uses Bedrock to propose the edit.
2. The API validates the draft, records the change in DynamoDB and generates the update notice for the organizer to review.
3. The organizer publishes. DynamoDB stores the new version, and the same event URL now shows the updated schedule and venue.
4. The API sends an `event.updated` event to EventBridge. The notifier Lambda sends the approved messages through SES, including accessibility information for guests who requested it and instructions for each crew role.
5. Guests can read the update on the web page or hear it through Polly. Guests and crew use their personal acknowledgement links, and the organizer tracks confirmations from DynamoDB.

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
| Cognito | Local accounts with password authentication and sessions |
| Gemini / Bedrock | Offline stub, Ollama with Qwen 3.5 4B, or Gemini with your own API key |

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
- **AI limits:** 60 assistant calls per event per day, 300 guest AI questions per event or portal per day, and 20 events per organization.
- **Infrastructure:** no always-on servers, no NAT gateway, no RDS. Lambdas run on arm64 and DynamoDB is on-demand. Logs are kept for 7 days.
- **Throttling:** API Gateway allows 25 requests per second.
- **Budget alert:** `ALERT_EMAIL` creates an AWS Budgets alert at 50% of a $1 monthly budget (`BUDGET_USD` changes it), and the site switches itself off at that point. It counts usage before credits, so it warns early.

### AI guards

Whatever model is used, code checks every answer: a new venue, date or time, capacity, contact email, address, entrance,
accessibility detail or guest note is kept only if the organizer wrote it. Otherwise the draft keeps the old value, says
so in its reply and asks a question. Ambiguous times ("at 7") are confirmed as AM or PM. See [docs/GEMINI.md](docs/GEMINI.md).
