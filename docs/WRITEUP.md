# Huddle: one link guests can trust, even when plans change

**Team:** chmod 777 · **Event:** Winter Hacks (WeMakeDevs × AWS) · **Repo:** <https://github.com/Vivek8749/Huddle> · **Video:** <add link>

## The problem

Organizers keep the schedule, venue details, invitations and registrations in separate tools. When something changes, they update every copy by hand. Guests, meanwhile, have to work out which message is current.

The pressure is highest on the day itself. At a campus winter festival, the cold forces an outdoor performance indoors shortly before it starts. The stage crew knows, but the entrance volunteers are still sending people to the lawn. A guest who needs step-free access loses the route they planned around, and the organizer can't tell who has actually received the change.

## What we built

Huddle is an AI-assisted event manager in which the event page *is* the source of truth. It works like Workday does for hiring. Every organization (a club, department or company) gets its own branded **events portal** on the shared platform, listing its events, and teammates join with a code to run them together:

1. **Create by chatting.** The organizer describes the event in plain language. An AI assistant drafts a structured page with sessions, venues, entrances and accessibility details, and lists what's still missing.
2. **Publish one link.** Guests get `/e/<slug>`, which also generates an e-invitation card with a QR code and collects registrations, including access needs.
3. **Change in the same conversation.** "Move the acapella set indoors" edits a draft. Huddle computes the exact diff in code. The AI drafts:
   - a guest notice;
   - an accessibility note for the new venue;
   - one instruction per crew role.

   The organizer reviews and edits all three, then publishes.
4. **Make it look like theirs.** The organizer drops in photos and short videos. The AI looks at them and composes the page: one of five themes, an accent colour taken from the photos, a cover, and a gallery that mixes pictures with short prompt cards ("Don't miss", "Getting there"), like a dating profile. Every choice can be changed by hand, and a plain **Details** form edits the content for people who'd rather not chat.
5. **Bring a design from Canva or Figma.** Teams that already have a designer can use their own page header. Huddle publishes one fixed layout as starter files and a small Figma plugin. The designer keeps the markers (`{title}`, `{date}`, `{venue}`, `{register}`) and changes everything around them. Upload the exported file and Huddle reads the layout and colours from it, picks the closest matching font it has, and fills the markers with the live event details. A file that doesn't follow the layout is turned away with a list of what to fix.
6. **Ask instead of searching.** The portal and each event page have a helper assistant ("Is there a ramp at the new venue?"). It answers only from the latest published details and says when it doesn't know.
7. **Reach the right people and confirm.** The same link updates at once, with the change highlighted and readable aloud. Each guest and crew member gets an email meant for them, and only guests who asked for access support get the accessibility details. Everyone gets a one-tap **Got it**, and the organizer watches confirmations arrive.

This covers both problem statements: one place to create, publish and update an event, and coordination of last-minute changes, with proof that critical instructions were received.

## How it uses AWS

| Need | Service |
|---|---|
| Web app | Amazon S3, served through Amazon API Gateway. The same template can put Amazon CloudFront in front (see *What's live today*) |
| Organizer accounts | Amazon Cognito (our own sign-in page, emailed codes, password reset) + JWT authorizer |
| API | Amazon API Gateway (HTTP API, throttled) + AWS Lambda (Node.js 22, arm64) |
| AI | AWS Lambda (Python 3.13): drafting events, change notices, invitation copy, page design and the guest helper. It calls **Google Gemini** today, and also has an Amazon Bedrock provider for **Amazon Nova 2 Lite** (see *What's live today*) |
| Data | Amazon DynamoDB (on-demand, single table, optimistic locking, atomic counters with TTL) |
| Change fan-out | Amazon EventBridge → Lambda notifier, with an Amazon SQS dead-letter queue |
| Email | Amazon SES (invitations, change notices, ack links) |
| Spoken updates | Amazon Polly (neural voice) |
| Event photos and videos | Amazon S3 (presigned uploads straight from the browser) |
| Upload safety | Amazon Rekognition content moderation on every photo and video frame |
| Infrastructure & ops | AWS SAM / CloudFormation, IAM least privilege, CloudWatch Logs and alarms, AWS Budgets |

### What's live today

The stack is deployed and running on AWS. Two parts are built and in the template, but AWS hasn't cleared our new account to use them yet:

- **Amazon Bedrock.** We built the AI for Nova 2 Lite first, but our account's calls to it are refused with an account-level restriction that only AWS Support can lift. So the AI Lambda calls the Google Gemini API (`gemini-3.8-flash`) instead, through the same Python skills, checks and review steps. The app header always names the model in use. With the AI switched off, the site falls back to built-in sample answers marked "[offline]".
- **Amazon CloudFront.** New accounts must be verified first, so API Gateway serves the web app and photos load straight from S3.

Each one is a single setting in the SAM template (`AiProvider`, `UseCloudFront`), with no code changes.

**Cost:** every AWS component is pay-per-use, with no idle servers, and both models we support (Gemini Flash and Nova 2 Lite) are low-cost ones. Limits are built in: daily caps on AI calls, spoken updates and uploads, throttling on the API, alarms that switch the site off if traffic spikes, and an AWS Budgets action that cuts the functions off at half of a $1 monthly budget.

## Design decisions

- **Deterministic diff, AI wording.** The model never decides *what* changed; it only explains it. This keeps change notices reliable even if a model response is weak.
- **Looks go live, facts get reviewed.** Theme, photos and gallery changes apply straight away. Changes to times, places or access details always go through review and a numbered version, because guests act on them.
- **Imported designs stay live.** A poster exported as a picture goes stale the moment a venue changes. Huddle removes the markers from the artwork and draws the real title, date, venue and register button in their place, so a published change reaches an imported header like any other page. The browser reads the file, so importing needs no extra server.
- **The organizer's facts win.** After every answer, plain code checks the AI's draft against what the organizer actually said. An invented venue, capacity or time is undone, and the assistant asks about it instead.
- **Draft, then publish.** The AI can't push anything to guests on its own, and every publish is a numbered version.
- **Structured output everywhere.** Each skill returns a pydantic-validated object, with one automatic repair attempt if validation fails.
- **Local-first development.** Every AWS integration has a local stand-in, so the full flow runs and is tested offline (vitest + pytest) without spending credits.
- **Polyglot by design.** The AI code is Python. The API, notifier and web app are Node/TypeScript, sharing one zod contracts package.

## What's next

- SMS and WhatsApp notices via Amazon SNS / AWS End User Messaging.
- A day-of "crew mode" with live check-ins per post.
- Multiple organizers per event, with roles.

## AI tools used

- **Claude Code (Anthropic, Claude Opus 5.5).** Used for scaffolding, implementation, tests, infrastructure-as-code and documentation, under the team's direction and review.
- **Codex (OpenAI).** Used for implementation and tests, including the guest questions inbox, draft change history and optional local AI, under the same direction and review.
- **Google Gemini (`gemini-3.8-flash`).** The model behind the product's AI features.
- **Amazon Bedrock (Amazon Nova 2 Lite).** Built in as an alternative provider, but not switched on yet, as explained in *What's live today*.
- **Qwen (open-weight, through Ollama).** Optional local AI for development.

## What we reused

- **PDF.js** (`pdfjs-dist`) reads uploaded Canva and Figma PDFs, and **PptxGenJS** (`pptxgenjs`) builds the PowerPoint starter file.
- The rest of the stack is standard open source: React, Vite, Tailwind CSS, zod and pydantic, plus the AWS SDKs.
- The Figma plugin is our own code. It isn't published in Figma's community, so for now it runs from the repo through the Figma desktop app's development mode.
