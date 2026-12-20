# Running Huddle's AI on Google Gemini

`AI_PROVIDER=gemini` makes the Python AI service call the Gemini API over HTTPS. No new dependency: the
provider is `services/ai/huddle_ai/llm/gemini.py` and uses only the standard library.

| Setting | Meaning |
|---|---|
| `GEMINI_API_KEY` | Required. Create one at <https://aistudio.google.com/apikey>. `GOOGLE_API_KEY` also works. |
| `GEMINI_MODEL` | Default `gemini-3.8-flash`. Any id from <https://ai.google.dev/gemini-api/docs/models>; `gemini-3.5-flash-lite` is cheaper. |
| `GEMINI_THINKING_LEVEL` | Optional (`minimal`, `low`, `medium`, `high`). Lower is faster. On AWS it defaults to `low`, so answers arrive before the 28-second limit. Locally it is only sent when set. |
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

## Guards

The model never has the last word on facts guests rely on. After every answer, `huddle_ai/grounding.py` and
`huddle_ai/guards.py` undo anything new that the organizer did not say, mention it in the reply and ask in `followUps`:

| Ambiguity | Guard |
|---|---|
| New venue name | replaced by "Venue to be confirmed" |
| Date or time changed with no date, time or "30 minutes later" style wording | change undone |
| "at 7" without AM/PM | asks "7 AM or 7 PM?" |
| Start date in the past, deadline after start, session outside event hours | asks, does not guess |
| Capacity not written as a number by the organizer | not set |
| Contact email not typed by the organizer | not set |
| Address, entrance, accessibility details not from the organizer | removed |
| Indoor/outdoor, host, time zone changed without being mentioned | change undone |
| A session or venue dropped without "remove/cancel/delete" | put back |
| Missing key, bad key, wrong model, quota, timeout, blocked answer | clear error, never a crash |
| Guest questions | answer shown only with a real quote from the published event data |
