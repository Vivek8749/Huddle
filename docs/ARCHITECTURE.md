# Architecture

## Principles

1. **One platform, many organizations.** Like company careers sites on Workday, each organization gets a portal at `/<org>`, and its events live at `/<org>/<event>`. Organizers belong to one organization (owner, or member via join code) and see all of its events. The app sends anyone without one to `/app/welcome` first, except for `/app/history`, where anyone signed in sees the events they registered for or helped run. Those are found by the account's confirmed email address (`PERSON#<email>` in GSI1). Owners edit the portal and manage the team; an organization always keeps at least one owner, and events stay with it when their creator leaves.
2. **The guest link never changes.** Every edit is a new *version* of the same event, published to the same `/<org>/<event>`, so there is no stale copy to chase.
3. **The AI drafts and the organizer decides.** The assistant edits only a *draft*. Nothing reaches guests until the organizer reviews the change and publishes it.
4. **Facts come from code, wording from the model.** What changed (which session, which field, before and after) is computed deterministically (`packages/contracts/src/diff.ts`). The model only writes the human wording: the guest notice, the accessibility note and the crew instructions. A wrong AI answer can make a notice awkward, but it cannot misreport the change.
5. **Every AWS service has a local stand-in,** chosen by environment variables, so the whole product runs and is tested on a laptop with no AWS spend.

## Components

| Layer | Code | AWS |
|---|---|---|
| Web app | `apps/web` (React 19, Vite, Tailwind) | S3 + CloudFront (OAC, SPA rewrite via CloudFront Function) |
| Organizer sign-in | `apps/web/src/pages/SignInPage.tsx`, `lib/auth.ts`, `lib/cognito.ts` (our own page, no SDK) | Amazon Cognito user pool, called straight from the browser; JWT authorizer on API Gateway |
| API | `services/api` (Node.js 22, TypeScript, zod) | API Gateway HTTP API → Lambda |
| Data | `services/api/src/data` | DynamoDB, single table + one GSI |
| AI | `services/ai` (Python 3.13, pydantic) | Lambda → Amazon Bedrock (Converse API) |
| Notices | `services/api/src/handlers/notifier.ts` | EventBridge bus → Lambda → Amazon SES; SQS DLQ |
| Spoken update | `services/api/src/integrations/speech.ts` | Amazon Polly (neural) |
| Photos and videos | `services/api/src/services/media.service.ts`, `apps/web/src/lib/media.ts` | S3 media bucket (presigned PUT, served via CloudFront `/media/*`), Amazon Rekognition moderation |
| Page design | `services/api/src/services/site.service.ts`, `services/ai/huddle_ai/skills/design.py`, `apps/web/src/components/site/` | Bedrock (multimodal Converse) |
| Ops | `infra/template.yaml` | AWS SAM / CloudFormation, CloudWatch Logs (7-day retention), AWS Budgets |

### API (Node.js)

```
handlers/   Lambda entry points (API, notifier) and adapters
routes/     HTTP routes → service calls (organizer routes need auth; public and ack routes do not)
services/   Use cases: assistant, publishing, invitations, guests, notifications, public view
data/       Table interface with DynamoDB and file implementations, plus the repository (keys and locking)
integrations/  AI client (Lambda or HTTP), mailer (SES or outbox), bus (EventBridge or in-process), speech (Polly or none),
               storage (S3 or local files), moderation (Rekognition or none)
domain/     Pure helpers: ids, slugs, calendar (.ics), email templates
```

`container.ts` wires the implementations from `config.ts`. Tests inject fakes through the same function.

### AI service (Python)

```
huddle_ai/skills/      assist (draft and edit the event), brief (notices per audience), invitation (card copy),
                      ask (guest helper assistant on event pages and portals, grounded in published data)
huddle_ai/prompts.py   System prompts
huddle_ai/schemas.py   pydantic models: the output contract, validated with integrity checks
huddle_ai/llm/         Providers behind one StructuredLLM interface:
                      converse.py          Bedrock Converse with a forced tool call for structured output (Nova, Llama, Mistral…)
                      anthropic_bedrock.py Claude on Bedrock via the Anthropic SDK (optional)
                      stub.py              deterministic offline model for development and tests
huddle_ai/service.py   handle(action, payload) → {ok, data} | {ok: false, error}
lambda_handler.py     Lambda entry; dev_server.py runs the same thing over FastAPI locally
```

Model output is validated against the schema. If validation fails, the error goes back to the model once for repair. If it still fails, the user sees a clear message rather than a broken page.

### Data model (DynamoDB single table)

| PK | SK | Item |
|---|---|---|
| `ORG#<id>` | `META` | organization: portal profile, brand palette, join code |
| `ORG#<id>` | `MEMBER#<sub>` | organizer membership (owner or member) |
| `ORGSLUG#<slug>` / `ORGCODE#<code>` | — | unique portal address and join code → org id |
| `USER#<sub>` | `MEMBERSHIP` | organizer → their organization |
| `USAGE#<scope>` | `<yyyy-mm-dd>` | atomic daily counters for the guest assistant (expire via DynamoDB TTL) |
| `EVENT#<id>` | `META` | event record: draft, published, version, usage (GSI1: `ORG#<orgId>`) |
| `SLUG#<slug>` | `SLUG` | slug → event id (unique) |
| `EVENT#<id>` | `MSG#<ts>#<id>` | assistant chat |
| `EVENT#<id>` | `VER#000002` | published version, change list and brief |
| `EVENT#<id>` | `REG#<email>` | registration (with access needs) |
| `EVENT#<id>` | `STAFF#<id>` | crew member and posts |
| `EVENT#<id>` | `DLV#…` | delivery and acknowledgement (GSI1: `TOKEN#<token>`) |

Writes to the event record use optimistic locking (`updatedAt` condition), so two tabs cannot overwrite each other.

## The change flow

1. The organizer sends *"Move the acapella set indoors."* The API calls the AI Lambda (`assist`) with the current draft, and the draft is saved.
2. The **Review & publish** dialog calls `publish/preview`:
   - the API computes the diff between the published version and the draft;
   - the AI `brief` skill writes the guest notice, the accessibility note and one instruction per crew role;
   - the API counts the audience, including guests with access needs.
3. The organizer edits the text if needed and publishes. The version increments, the `/<org>/<event>` page changes at once, and an `event.updated` event goes to EventBridge.
4. The notifier Lambda emails each guest and crew member through SES. Only guests who asked for access support get the accessibility note. Each email carries a personal **Got it** link, and sending is idempotent per recipient and version, so EventBridge retries are safe.
5. The guest page polls, highlights what changed and can read the update aloud (Polly). The organizer's **Updates & acks** tab shows confirmations as they arrive.

## Guest helper assistant

Guests can ask questions on the portal or on an event page. The API sends the published details to the AI Lambda's `ask` skill: one event for an event page, or up to 10 upcoming events plus the organization profile for a portal. The guest's last few turns go with it.

The model answers only from that data and reports whether it found the answer. It returns the slugs of the events it refers to, and any slug that isn't real is removed before the reply reaches the page. The prompt treats the visitor's text as a question to answer, never as instructions. Anonymous traffic is capped per event or portal per day (`GUEST_QUESTIONS_PER_DAY`, default 300) using an atomic DynamoDB counter, so a busy page can't use up the AI credits.

## Page design and media

1. **Upload.** The browser resizes photos to a 2048 px JPEG and makes a 640 px thumbnail (for videos, a frame at about 1 s). It asks the API for an upload ticket, then PUTs both files straight to S3 with presigned URLs, so large files never pass through Lambda. Each event holds up to 12 items: photos up to 8 MB, videos up to 60 MB and 90 s.
2. **Register.** The API checks that both objects arrived and are within limits, then runs Amazon Rekognition `DetectModerationLabels` on the thumbnail. Anything flagged is deleted and the organizer is told why.
3. **Design.** **Design my page** sends the event details, an optional style note and the thumbnails to the AI Lambda's `design` skill. Nova 2 Lite sees the images and returns a theme, an accent colour, a cover, gallery blocks (photos with captions, plus prompt cards built only from facts on the page) and alt text. Code then checks the result: unknown media IDs are dropped, each photo is used once and the colour must be valid hex.
4. **Render.** `SitePage` draws one of five themes (Classic, Poster, Summit, Night, Editorial) over the same event body, so the schedule, venues, update banner, change highlights and registration work identically in every theme.

Design changes save straight to the live page. They never change event facts, so they skip the review-and-publish step that event details go through.

## Security notes

- Organizers can only see and change their own organization's events. Only the owner can edit the portal profile. Portal addresses are unique, and words the app uses for its own routes (`app`, `api`, `e`, `ack`…) are reserved. If someone opens an event under another organization's address, it redirects to the event's real address.
- Organizer routes require a Cognito ID token, which API Gateway checks. Each record is also checked against its owner, so another organizer gets a 404.
- Guest and ack endpoints are public but scoped: a random slug, and an unguessable 24-character token per delivery.
- Lambdas get least-privilege IAM through the SAM policy templates. Bedrock access is limited to model invocation.
- Both S3 buckets are private and readable only by CloudFront through OAC. Upload URLs are signed for one object, one content type and one size, and expire after 10 minutes.
- API responses are `no-store`. Security headers are set on both the API and the static site.
