# Huddle: one link guests can trust, even when plans change

**Team:** chmod 777 · **Event:** Winter Hacks (WeMakeDevs × AWS) · **Repo:** <https://github.com/Vivek8749/Huddle> · **Video:** <add link>

## The problem

Organizers keep the schedule, venue details, invitations and registrations in separate tools. When something changes, they update every copy by hand. Guests, meanwhile, have to work out which message is current.

The pressure is highest on the day itself. At a campus winter festival, the cold forces an outdoor performance indoors shortly before it starts. The stage crew knows, but the entrance volunteers are still sending people to the lawn. A guest who needs step-free access loses the route they planned around, and the organizer can't tell who has actually received the change.

## What we built

Huddle is an AI-assisted event manager in which the event page *is* the source of truth. It works like Workday does for hiring. Every organization (a club, department or company) gets its own branded **events portal** on the shared platform, listing its events, and teammates join with a code to run them together:

1. **Create by chatting.** The organizer describes the event in plain language. An assistant on Amazon Bedrock drafts a structured page with sessions, venues, entrances and accessibility details, and lists what's still missing.
2. **Publish one link.** Guests get `/e/<slug>`, which also generates an e-invitation card with a QR code and collects registrations, including access needs.
3. **Change in the same conversation.** "Move the acapella set indoors" edits a draft. Huddle computes the exact diff in code. The AI drafts:
   - a guest notice;
   - an accessibility note for the new venue;
   - one instruction per crew role.

   The organizer reviews and edits all three, then publishes.
4. **Make it look like theirs.** The organizer drops in photos and short videos. The AI (Nova 2 Lite is multimodal) looks at them and composes the page: one of five themes, an accent colour taken from the photos, a cover, and a gallery that mixes pictures with short prompt cards ("Don't miss", "Getting there"), like a dating profile. Every choice can be changed by hand, and a plain **Details** form edits the content for people who'd rather not chat.
5. **Bring a design from Canva or Figma.** Teams that already have a designer can use their own page header. Huddle publishes one fixed layout as starter files and a small Figma plugin. The designer keeps the markers (`{title}`, `{date}`, `{venue}`, `{register}`) and changes everything around them. Upload the exported file and Huddle reads the layout and colours from it, picks the closest matching font it has, and fills the markers with the live event details. A file that doesn't follow the layout is turned away with a list of what to fix.
6. **Ask instead of searching.** The portal and each event page have a helper assistant ("Is there a ramp at the new venue?"). It answers only from the latest published details and says when it doesn't know.
7. **Reach the right people and confirm.** The same link updates at once, with the change highlighted and readable aloud. Each guest and crew member gets an email meant for them, and only guests who asked for access support get the accessibility details. Everyone gets a one-tap **Got it**, and the organizer watches confirmations arrive.

This covers both problem statements: one place to create, publish and update an event, and coordination of last-minute changes, with proof that critical instructions were received.

## How it uses AWS

| Need | Service |
|---|---|
| Static web app worldwide | Amazon S3 + Amazon CloudFront (OAC, CloudFront Function for SPA routes) |
| Organizer accounts | Amazon Cognito (our own sign-in page, emailed codes, password reset) + JWT authorizer |
| API | Amazon API Gateway (HTTP API, throttled) + AWS Lambda (Node.js 22, arm64) |
| AI | AWS Lambda (Python 3.13) + Amazon Bedrock Converse API, using **Amazon Nova 2 Lite**: drafting events, change notices, invitation copy, and the guest helper assistant |
| Data | Amazon DynamoDB (on-demand, single table, optimistic locking, atomic counters with TTL) |
| Change fan-out | Amazon EventBridge → Lambda notifier, with an Amazon SQS dead-letter queue |
| Email | Amazon SES (invitations, change notices, ack links) |
| Spoken updates | Amazon Polly (neural voice) |
| Event photos and videos | Amazon S3 (private bucket, presigned uploads from the browser, served through CloudFront) |
| Upload safety | Amazon Rekognition content moderation on every photo and video frame |
| Infrastructure & ops | AWS SAM / CloudFormation, IAM least privilege, CloudWatch Logs, AWS Budgets |

**Cost:** we built on student promotional credits, so we chose Nova 2 Lite, a low-cost first-party model, rather than a premium model. Every component is pay-per-use, with no idle servers. Assistant calls are capped per event per day, and a Budgets alert counts spend *before* credits. The model is one parameter: the Python service also supports open-weight models through Converse, and Claude through Bedrock.

## Design decisions

- **Deterministic diff, AI wording.** The model never decides *what* changed; it only explains it. This keeps change notices reliable even if a model response is weak.
- **Looks go live, facts get reviewed.** Theme, photos and gallery changes apply straight away. Changes to times, places or access details always go through review and a numbered version, because guests act on them.
- **Imported designs stay live.** A poster exported as a picture goes stale the moment a venue changes. Huddle removes the markers from the artwork and draws the real title, date, venue and register button in their place, so a published change reaches an imported header like any other page. The browser reads the file, so importing needs no extra server.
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
- **Amazon Bedrock (Amazon Nova 2 Lite).** The AI inside the product.

## What we reused

- **PDF.js** (`pdfjs-dist`) reads uploaded Canva and Figma PDFs, and **PptxGenJS** (`pptxgenjs`) builds the PowerPoint starter file.
- The rest of the stack is standard open source: React, Vite, Tailwind CSS, zod and pydantic, plus the AWS SDKs.
- The Figma plugin is our own code. It isn't published in Figma's community, so for now it runs from the repo through the Figma desktop app's development mode.
