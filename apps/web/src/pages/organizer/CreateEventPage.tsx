/** Create an event: tap through the cards, start from the sample, or describe it to the assistant. */
import { ArrowRight, Sparkles, TicketCheck } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { useNavigate } from 'react-router';
import { Button, ErrorNote } from '../../components/ui';
import { api } from '../../lib/api';
import { loadConfig } from '../../lib/config';
import { useLoad } from '../../lib/hooks';
import { EventDeck } from './EventDeck';
import { useOrg } from './org/context';
import './dashboard.css';

const FROSTLIGHT =
  'Our campus winter festival, Frostlight 2026, is on 23 December from 4 to 10 PM on the Central Lawn. Opening ceremony at 4, food stalls all evening, Harmonix acapella at 7 on the open-air stage, and a lantern walk at 9:15. Student Center Hall B is the indoor backup: use the East entrance, it has a ramp and a lift. Up to 400 guests.';

export function CreateEventPage() {
  const navigate = useNavigate();
  const org = useOrg().orgView.organization!;
  const { data: config } = useLoad(loadConfig, []);
  const aiEnabled = Boolean(config?.ai.provider) && !/offline|stub|AI off/i.test(config!.ai.provider);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [prompt, setPrompt] = useState('');
  const [describing, setDescribing] = useState(false);

  const open = (id: string) => navigate(`/app/events/${id}`);

  async function draft(text: string) {
    setBusy(true);
    setError('');
    try {
      open((await api.createEvent(text)).view.event.id);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  function describe(event: FormEvent) {
    event.preventDefault();
    if (prompt.trim()) void draft(prompt.trim());
  }

  return (
    <div className="huddle-dashboard huddle-column">
      <section className="hd-create" aria-labelledby="hd-create-title">
        <header>
          <div>
            <p className="hd-eyebrow">{org.name.toUpperCase()}</p>
            <h1 id="hd-create-title">Create an event</h1>
          </div>
        </header>
        <EventDeck onCreated={(view) => open(view.event.id)} />
        <div className="hd-alternates">
          <button type="button" onClick={() => void draft(FROSTLIGHT)} disabled={busy}>
            <TicketCheck aria-hidden />
            <span>
              <b>Try the Frostlight sample</b>
              <small>Explore a ready-made festival draft</small>
            </span>
            <ArrowRight aria-hidden />
          </button>
          {aiEnabled && (
            <button type="button" onClick={() => setDescribing(!describing)} aria-expanded={describing} disabled={busy}>
              <Sparkles aria-hidden />
              <span>
                <b>Get AI help</b>
                <small>Describe your event in your own words</small>
              </span>
              <ArrowRight aria-hidden />
            </button>
          )}
        </div>
        {describing && (
          <form className="hd-ai-form" onSubmit={describe}>
            <label htmlFor="ai-event-prompt">Describe your event for the assistant</label>
            <textarea
              id="ai-event-prompt"
              rows={3}
              maxLength={4000}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Tell us the date, venue, schedule and anything guests should know…"
            />
            <Button type="submit" variant="cue" busy={busy} disabled={!prompt.trim()}>
              Draft with AI <Sparkles className="size-4" />
            </Button>
          </form>
        )}
        {error && <ErrorNote error={error} />}
      </section>
    </div>
  );
}
