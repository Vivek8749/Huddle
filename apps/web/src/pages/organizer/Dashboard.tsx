import { formatDateTime } from '@huddle/contracts';
import { ArrowRight, CalendarDays, Link2, MapPin, Plus, Sparkles, TicketCheck } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Badge, Button, ErrorNote, Spinner } from '../../components/ui';
import { api } from '../../lib/api';
import { currentEmail } from '../../lib/auth';
import { loadConfig } from '../../lib/config';
import { timeAgo, useLoad } from '../../lib/hooks';
import { EventDeck } from './EventDeck';
import { useOrg } from './org/context';
import './dashboard.css';

const FROSTLIGHT = 'Our campus winter festival, Frostlight 2026, is on 23 December from 4 to 10 PM on the Central Lawn. Opening ceremony at 4, food stalls all evening, Harmonix acapella at 7 on the open-air stage, and a lantern walk at 9:15. Student Center Hall B is the indoor backup: use the East entrance, it has a ramp and a lift. Up to 400 guests.';

export function Dashboard() {
  const navigate = useNavigate();
  const { orgView } = useOrg();
  const { data: events, error, loading, reload } = useLoad(() => api.listEvents(), []);
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState('');
  const [aiPrompt, setAiPrompt] = useState('');
  const [showAi, setShowAi] = useState(false);
  const [aiEnabled, setAiEnabled] = useState(false);
  useEffect(() => { void loadConfig().then((config) => setAiEnabled(Boolean(config.ai.provider) && !/offline|stub|AI off/i.test(config.ai.provider))); }, []);

  async function trySample() {
    setBusy(true);
    setErrorText('');
    try {
      const res = await api.createEvent(FROSTLIGHT);
      navigate(`/app/events/${res.view.event.id}`);
    } catch (err) {
      setErrorText((err as Error).message);
      setBusy(false);
    }
  }

  async function createWithAi(event: FormEvent) {
    event.preventDefault();
    if (!aiPrompt.trim()) return;
    setBusy(true);
    setErrorText('');
    try {
      const res = await api.createEvent(aiPrompt.trim());
      navigate(`/app/events/${res.view.event.id}`);
    } catch (err) {
      setErrorText((err as Error).message);
      setBusy(false);
    }
  }

  const unlisted = events?.filter((e) => !e.orgSlug).length ?? 0;

  return (
    <div className="huddle-dashboard huddle-column">
      <section className="hd-welcome">
        <div className="hd-welcome-copy">
          <p className="hd-eyebrow">YOUR HUDDLE · {currentEmail() ?? 'EVENT STUDIO'}</p>
          <h1>Your events.</h1>
          <p className="hd-welcome-note">Build the page, share the invite and keep guests in the loop.</p>
        </div>
        <div className="hd-poster" aria-hidden="true"><img src="/landing/ticket.webp" alt="" /></div>
        <div className="hd-quicklinks"><a href="#my-events"><CalendarDays /> {events?.length ?? 0} {events?.length === 1 ? 'event' : 'events'} <ArrowRight /></a>{orgView.organization && <Link to="/app/organization">{orgView.organization.name} <ArrowRight /></Link>}</div>
      </section>

      <section className="hd-create" aria-labelledby="hd-create-title">
        <header><div><p className="hd-eyebrow">PICK A CARD, ANY CARD</p><h2 id="hd-create-title">Create an event</h2></div><span className="hd-sticker"><Plus aria-hidden="true" /> NEW PLAN</span></header>
        <EventDeck
          organizationName={orgView.organization?.name ?? null}
          onCreated={(view) => navigate(`/app/events/${view.event.id}`)}
        />
        <div className="hd-alternates"><button type="button" onClick={() => void trySample()} disabled={busy}><TicketCheck /> <span><b>Try the Frostlight sample</b><small>Explore a ready-made festival draft</small></span><ArrowRight /></button>{aiEnabled && <button type="button" onClick={() => setShowAi((value) => !value)} disabled={busy}><Sparkles /> <span><b>Get AI help</b><small>Describe your event in your own words</small></span><ArrowRight /></button>}</div>
        {showAi && <form className="hd-ai-form" onSubmit={createWithAi}><label htmlFor="ai-event-prompt">Describe your event for the assistant</label><textarea id="ai-event-prompt" rows={3} maxLength={4000} value={aiPrompt} onChange={(e) => setAiPrompt(e.target.value)} placeholder="Tell us the date, venue, schedule and anything guests should know…" /><Button type="submit" variant="cue" busy={busy} disabled={!aiPrompt.trim()}>Draft with AI <Sparkles className="size-4" /></Button></form>}
        {errorText && <ErrorNote error={errorText} />}
      </section>

      <section className="hd-events" id="my-events" aria-labelledby="hd-events-title">
        <div className="hd-events-heading"><div><p className="hd-eyebrow">YOUR PLANS, ALL TOGETHER</p><h2 id="hd-events-title">My events <span>{events?.length ?? 0}</span></h2></div><MapPin aria-hidden="true" /></div>
        {orgView.organization && unlisted > 0 && (
          <Link to="/app/organization#add-events" className="hd-portal-note">
            <span>{unlisted === 1 ? '1 event isn’t' : `${unlisted} events aren’t`} on {orgView.organization.name}’s portal.</span> <b>Add {unlisted === 1 ? 'it' : 'them'} <ArrowRight /></b>
          </Link>
        )}
        {loading ? <Spinner /> : error ? <ErrorNote error={error} onRetry={() => void reload()} /> : !events?.length ? <div className="hd-empty"><span>✳</span><div><h3>Your next great plan starts here.</h3><p>Create an event above and your dashboard will keep it close.</p></div></div> : <ul className="hd-event-list">{events.map((event) => <li key={event.id} className="hd-event-item"><Link to={`/app/events/${event.id}`} className="hd-event-row"><span className="hd-event-icon"><CalendarDays /></span><span className="hd-event-info"><b>{event.title}</b><small>{event.startsAt ? formatDateTime(event.startsAt) : 'Date to be confirmed'} · updated {timeAgo(event.updatedAt)}</small></span>{event.hasUnpublishedChanges && event.status === 'published' && <Badge tone="amber">Changes to publish</Badge>}<Badge tone={event.status === 'published' ? 'green' : 'slate'}>{event.status === 'published' ? 'Live' : 'Draft'}</Badge><ArrowRight className="hd-row-arrow" /></Link>{event.status === 'published' && <Link className="hd-share-link" to={`/app/events/${event.id}?share=1`}><Link2 /> Share guest link</Link>}</li>)}</ul>}
      </section>
    </div>
  );
}
