# Running Huddle's AI on Google Gemini

`AI_PROVIDER=gemini` makes the Python AI service call the Gemini API over HTTPS. No new dependency: the
provider is `services/ai/huddle_ai/llm/gemini.py` and uses only the standard library.

| Setting | Meaning |
|---|---|
| `GEMINI_API_KEY` | Required by the startup and deployment scripts. Create one at <https://aistudio.google.com/apikey>. The Python service itself also accepts `GOOGLE_API_KEY`. |
| `GEMINI_MODEL` | Default `gemini-3.8-flash`. Choose a supported model ID from <https://ai.google.dev/gemini-api/docs/models>. |
| `GEMINI_THINKING_LEVEL` | Optional (`minimal`, `low`, `medium`, `high`). New AWS stacks default to `low` to reduce latency. Existing stacks retain their setting unless overridden. Locally this option is sent only when set. |
| `AI_TEMPERATURE` | Optional. Only sent when set. |
| `AI_MAX_OUTPUT_TOKENS` | Default 8192 for Gemini (thinking tokens count against it). |

## Run locally

```bash
export GEMINI_API_KEY=your-key
AI_PROVIDER=gemini npm run dev       # open http://localhost:5173, header shows "Google Gemini · <model>"
```

## Deploy to AWS

```bash
AI_PROVIDER=gemini GEMINI_API_KEY=your-key MAIL_FROM=you@example.com ALERT_EMAIL=you@example.com scripts/deploy.sh
```

The key is stored as a `NoEcho` CloudFormation parameter and set on the AI Lambda as an environment variable. It is
hidden in CloudFormation but visible to anyone who can open the Lambda's configuration. Bedrock stays denied for the
Lambda role. Switch back with `AI_PROVIDER=stub` (or `bedrock`); no data is lost.

## Response handling

The provider requests JSON-schema output, validates it with Pydantic and allows one repair attempt by default. It uses a 24-second request budget within the AI Lambda's 28-second timeout. Retryable HTTP statuses (429, 500, 502, 503 and 504) can trigger up to two retries within that budget. Transport failures, including incomplete and malformed HTTP responses, return a retryable upstream error to the app.

## Guards

For model-backed organizer edits, `huddle_ai/grounding.py` and `huddle_ai/guards.py` compare proposed details with the
organizer's current message and recent history. They can undo unsupported changes, explain the correction and ask in
`followUps`. The deterministic `stub` provider is explicitly exempt because it returns a fixed sample event. These
checks reduce unsupported edits; they are not a general guarantee that model output is correct. Examples include:

| Ambiguity | Guard |
|---|---|
| New venue name | replaced by "Venue to be confirmed" |
| Date or time changed with no relevant cue, such as "30 minutes later" | Existing time is restored; missing initial date or time is identified as a placeholder. |
| "at 7" without AM/PM or other day-half wording | Asks "7 AM or 7 PM?". Date ranges ("from 10 to 14 Dec"), quantities and ranges with a shared day-half cue ("from 5 to 8 PM") avoid this extra question. |
| Start date in the past, deadline after start, session outside event hours | Asks for clarification. Review the draft to resolve these warnings before publishing. |
| Capacity not written as a number by the organizer | not set |
| Contact email not typed by the organizer | not set |
| Address, entrance, accessibility details not from the organizer | removed |
| Indoor/outdoor, host, time zone changed without being mentioned | change undone |
| A session or venue dropped without a removal cue | Restores the missing item. Recognizes phrases such as "cancel", "get rid of", "take out" and "call off". |
| Missing key, bad key, wrong model, quota, timeout, blocked answer | Returns an actionable error message. |
| Guest questions | For Gemini, answer is shown only if its evidence string is a matching excerpt from the published data. This substring check does not verify that every claim in the answer follows from the excerpt. |

The assistant prioritizes newly generated venue questions, then guard questions, then the model's own follow-ups, with up to three displayed.
