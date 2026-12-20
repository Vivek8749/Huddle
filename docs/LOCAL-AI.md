# Local Qwen and guest questions

Run `ollama list` to check that `qwen3.5:4b` is installed. Start Ollama if needed, then run
`npm run dev:qwen` and open [Huddle](http://127.0.0.1:5174/app). The web app uses port 5174,
the Node API uses 8797, and the Python service uses 8798. Model requests go to Ollama on
127.0.0.1 port 11434. Set `OLLAMA_MODEL` to test another locally installed structured chat model.

The Qwen instance stores its own accounts and events under `.data/qwen/`. To use the regular
development database instead, stop the regular dev server and run `AI_PROVIDER=ollama npm run dev`.
Avoid running two API processes against the same JSON database.

## Try the organizer assistant

1. Create a local account and organization. Choose **New event → Get AI help**.
2. Try “Create a Tech Meetup on 12 January 2027 from 5 pm to 8 pm at Rose Garden. Max 80 guests.”
3. Check the draft before publishing. The first request can take longer while Ollama loads.
4. Open **Assistant** and try “Rename the event to Winter Fun and change capacity to 123.”
5. Open **Change history** to see the saved differences and who made them. **Publish** updates the guest page.

The assistant can set fields, add or remove locations and sessions, and append or remove guest notes.
It validates the proposed actions together on a copy. An invalid plan gets one repair attempt by default.
Organizer questions can return a reply with no edits. History starts when this feature is installed
and covers event details, including manual edits and draft resets. It excludes invitation and page design edits.

## Try the guest handoff

1. Open the published page in a second tab. Ask for the start time, then ask about an unlisted pet policy.
2. If the answer is missing, choose **No thanks** or **Send to organizer**. Only the selected question
   goes to the team. Keep that tab open. Its private receipt survives a refresh in the same tab.
3. In the studio, open **Questions**. An organizer can answer directly. For a volunteer, add them
   under **Crew**, choose **Copy inbox link**, then share that link privately. Anyone holding it
   can read and answer that event’s questions. Generating a replacement or removing the crew member
   revokes access. Local links work on the machine running Huddle.
4. The first reply closes the question. The guest chat checks for it every five seconds while
   the tab is visible. Replies stay private and do not become published event facts.
5. Questions from the organization portal go to **Portal questions** on the organization dashboard.
   Event volunteers only see their assigned event inbox.

Delivery is in the app. No email or external messaging service is required. Qwen checks a supporting
quote against the published data, but the check cannot establish whether every claim follows from it.
Gemini uses the same supporting-quote check. Review generated event details before publishing. See
[Gemini setup and guard behavior](GEMINI.md) for more about the checks shared by real-model providers.
