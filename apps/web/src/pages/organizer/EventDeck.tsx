/**
 * Create an event by tapping cards instead of filling in a form. Each choice prints onto the
 * ticket beside the deck, and tapping a line on the ticket jumps back to that card.
 */
import { type CreateEventBody, currentTimezone, type OrganizerEventView, type Theme } from '@huddle/contracts';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CalendarPlus,
  CalendarDays,
  Check,
  Clock3,
  Gem,
  MapPin,
  Mic2,
  Minus,
  Moon,
  PartyPopper,
  Plus,
  Presentation,
  Sparkles,
  Sun,
  Sunrise,
  Sunset,
  Tent,
  Trees,
  UserRound,
} from 'lucide-react';
import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { inkOn } from '../../components/site/themes';
import { Button, cx, ErrorNote } from '../../components/ui';
import { api } from '../../lib/api';
import './event-deck.css';

type Scope = 'personal' | 'organization';

interface Kind {
  key: string;
  name: string;
  tag: string;
  image: string;
  icon: ReactNode;
  theme: Theme;
  accent: string;
  ideas: string[];
}

const KINDS: Kind[] = [
  { key: 'festival', name: 'Festival', tag: 'Stalls, stages, all day', image: '/landing/sunset.webp', icon: <Tent />, theme: 'poster', accent: '#ffa7c6', ideas: ['Winter Lights Festival', 'Campus Carnival', 'Street Food Fest'] },
  { key: 'party', name: 'Party', tag: 'Music up, lights down', image: '/landing/disco.webp', icon: <PartyPopper />, theme: 'poster', accent: '#f59e0b', ideas: ['Rooftop Social', 'Neon Night', 'New Year Bash'] },
  { key: 'show', name: 'Concert or show', tag: 'One stage, one night', image: '/landing/night.webp', icon: <Mic2 />, theme: 'night', accent: '#8b5cf6', ideas: ['Acoustic Evening', 'Battle of the Bands', 'Late Night Live'] },
  { key: 'talk', name: 'Talk or workshop', tag: 'Learn, build, meet', image: '/landing/summit.webp', icon: <Presentation />, theme: 'summit', accent: '#2563eb', ideas: ['Dev Meetup', 'Design Workshop', 'Founders’ Fireside'] },
  { key: 'gala', name: 'Wedding or gala', tag: 'Dressed up, sat down', image: '/landing/editorial.webp', icon: <Gem />, theme: 'editorial', accent: '#10b981', ideas: ['Our Wedding Day', 'Winter Gala', 'Anniversary Dinner'] },
  { key: 'other', name: 'Something else', tag: 'You tell us', image: '/landing/ticket.webp', icon: <Sparkles />, theme: 'classic', accent: '#f59e0b', ideas: ['Community Day', 'Open House', 'Game Night'] },
];

const TIMES = [
  { name: 'Morning', minutes: 10 * 60, icon: <Sunrise /> },
  { name: 'Afternoon', minutes: 14 * 60, icon: <Sun /> },
  { name: 'Evening', minutes: 18 * 60, icon: <Sunset /> },
  { name: 'Late', minutes: 21 * 60, icon: <Moon /> },
];
const LENGTHS = [
  { name: '2 hours', minutes: 120 },
  { name: '3 hours', minutes: 180 },
  { name: '4 hours', minutes: 240 },
  { name: 'All day', minutes: 480 },
];
const PLACES = {
  outdoor: { name: 'Outdoors', tag: 'Lawns, rooftops, streets', icon: <Trees />, ideas: ['Central Lawn', 'Open-air Stage', 'Rooftop'] },
  indoor: { name: 'Indoors', tag: 'Halls, cafés, studios', icon: <Building2 />, ideas: ['Main Hall', 'Auditorium', 'Café'] },
};
type Place = keyof typeof PLACES | 'later';
const EXTRAS = ['Free entry', 'Bring a friend', 'Food and drinks available', 'Family friendly', 'Dress warmly', 'Beginners welcome'];

const STEPS = ['Kind', 'Name', 'When', 'Where', 'Extras'];
const QUESTIONS = ['What are we throwing?', 'Give it a name.', 'Save the date.', 'Where’s it happening?', 'Any finishing touches?'];
const LAST = STEPS.length - 1;

const pad = (n: number) => String(n).padStart(2, '0');
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromKey = (key: string) => {
  const [y = 1970, m = 1, d = 1] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const clock = (minutes: number) =>
  new Date(2000, 0, 1, 0, minutes).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
/** Wall-clock arithmetic, so an event that runs past midnight ends on the next day. */
function localDateTime(day: string, minutes: number) {
  const d = fromKey(day);
  d.setDate(d.getDate() + Math.floor(minutes / 1440));
  return `${dayKey(d)}T${pad(Math.floor((minutes % 1440) / 60))}:${pad(minutes % 60)}`;
}
function upcomingDays(count: number) {
  const today = new Date();
  return Array.from({ length: count }, (_, i) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + i + 1));
}

export function EventDeck({
  organizationName,
  onCreated,
}: {
  organizationName: string | null;
  onCreated: (view: OrganizerEventView) => void;
}) {
  const [step, setStep] = useState(0);
  const [kind, setKind] = useState<Kind | null>(null);
  const [title, setTitle] = useState('');
  const [day, setDay] = useState<string | null>(null);
  const [start, setStart] = useState(18 * 60);
  const [length, setLength] = useState(240);
  const [place, setPlace] = useState<Place | null>(null);
  const [venue, setVenue] = useState('');
  const [extras, setExtras] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [scope, setScope] = useState<Scope>('personal');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [days] = useState(() => upcomingDays(28));
  const question = useRef<HTMLHeadingElement>(null);
  const datePicker = useRef<HTMLInputElement>(null);
  const deck = useRef<HTMLDivElement>(null);
  const moved = useRef(false);

  // Announce each new card to screen readers, but don't steal focus when the page first loads.
  // Cards differ in height, so the page can end up past the new one. Go back to its top if so.
  useEffect(() => {
    if (!moved.current) return;
    question.current?.focus({ preventScroll: true });
    const { top } = deck.current!.getBoundingClientRect();
    if (top >= parseFloat(getComputedStyle(deck.current!).scrollMarginTop) && top < window.innerHeight / 2) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    deck.current!.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
  }, [step]);

  const go = (next: number) => {
    moved.current = true;
    setStep(Math.min(LAST, Math.max(0, next)));
  };
  const ready = Boolean(title.trim() && day);
  const customDay = day && !days.some((d) => dayKey(d) === day) ? day : null;
  const description = [...extras, note.trim()].filter(Boolean).map((s) => (/[.!?]$/.test(s) ? s : `${s}.`)).join(' ');
  const onEnter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') go(step + 1);
  };

  async function create() {
    if (!ready || !day) return;
    setBusy(true);
    setError('');
    const hasVenue = place !== 'later' && venue.trim();
    const body: CreateEventBody = {
      title: title.trim(),
      startsAt: localDateTime(day, start),
      endsAt: localDateTime(day, start + length),
      timezone: currentTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'),
      venue: hasVenue || undefined,
      indoor: hasVenue ? place === 'indoor' : undefined,
      description: description || undefined,
      scope: organizationName ? scope : 'personal',
    };
    try {
      let { view } = await api.createManualEvent(body);
      if (kind) {
        // The event exists at this point, so a failed restyle must not look like a failed create.
        view = await api.saveSite(view.event.id, { ...view.site, theme: kind.theme, accent: kind.accent }).catch(() => view);
      }
      onCreated(view);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const cards = [
    <div key="kind" className="deck-grid deck-kinds" role="group" aria-label="Kind of event">
      {KINDS.map((k) => (
        <button
          key={k.key}
          type="button"
          className="deck-kind"
          aria-pressed={kind?.key === k.key}
          onClick={() => {
            setKind(k);
            go(1);
          }}
        >
          <img src={k.image} alt="" />
          <span className="deck-kind-icon">{k.icon}</span>
          <span className="deck-kind-text">
            <b>{k.name}</b>
            <small>{k.tag}</small>
          </span>
        </button>
      ))}
    </div>,

    <div key="name" className="deck-stack">
      <input
        className="deck-headline"
        aria-label="Event name"
        placeholder="Type it here…"
        maxLength={200}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={onEnter}
      />
      <p className="deck-hint">Or start from one of these</p>
      <div className="deck-grid deck-ideas" role="group" aria-label="Name ideas">
        {(kind ?? KINDS[KINDS.length - 1]!).ideas.map((idea) => (
          <button key={idea} type="button" className="deck-idea" aria-pressed={title === idea} onClick={() => setTitle(idea)}>
            {idea}
          </button>
        ))}
      </div>
    </div>,

    <div key="when" className="deck-stack">
      <div className="deck-days" role="group" aria-label="Day">
        <button
          type="button"
          className="deck-day deck-day-other"
          aria-pressed={Boolean(customDay)}
          onClick={() => {
            const input = datePicker.current;
            if (!input) return;
            try {
              input.showPicker();
            } catch {
              input.focus();
            }
          }}
        >
          {customDay ? (
            <DayFace date={fromKey(customDay)} />
          ) : (
            <>
              <CalendarPlus />
              <small>Another date</small>
            </>
          )}
        </button>
        <input
          ref={datePicker}
          className="deck-date-picker"
          type="date"
          tabIndex={-1}
          aria-label="Another date"
          min={dayKey(new Date())}
          value={day ?? ''}
          onChange={(e) => e.target.value && setDay(e.target.value)}
        />
        {days.map((d) => {
          const key = dayKey(d);
          return (
            <button
              key={key}
              type="button"
              className={cx('deck-day', (d.getDay() === 0 || d.getDay() === 6) && 'is-weekend')}
              aria-pressed={day === key}
              aria-label={d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}
              onClick={() => setDay(key)}
            >
              <DayFace date={d} />
            </button>
          );
        })}
      </div>
      <div className="deck-grid deck-times" role="group" aria-label="Start time">
        {TIMES.map((t) => (
          <button key={t.name} type="button" className="deck-tile" aria-label={`${t.name}, ${clock(t.minutes)}`} aria-pressed={start === t.minutes} onClick={() => setStart(t.minutes)}>
            {t.icon}
            <b>{t.name}</b>
            <small>{clock(t.minutes)}</small>
          </button>
        ))}
      </div>
      <div className="deck-tune">
        <div className="deck-stepper" role="group" aria-label="Fine-tune the start time">
          <button type="button" aria-label="30 minutes earlier" disabled={start < 30} onClick={() => setStart(start - 30)}>
            <Minus />
          </button>
          <span aria-live="polite">
            Starts <b>{clock(start)}</b>
          </span>
          <button type="button" aria-label="30 minutes later" disabled={start > 1380} onClick={() => setStart(start + 30)}>
            <Plus />
          </button>
        </div>
        <div className="deck-chips" role="group" aria-label="How long">
          {LENGTHS.map((l) => (
            <button key={l.name} type="button" className="deck-chip" aria-pressed={length === l.minutes} onClick={() => setLength(l.minutes)}>
              {l.name}
            </button>
          ))}
        </div>
      </div>
    </div>,

    <div key="where" className="deck-stack">
      <div className="deck-grid deck-places" role="group" aria-label="Type of place">
        {(Object.keys(PLACES) as Array<keyof typeof PLACES>).map((key) => (
          <button key={key} type="button" className="deck-tile" aria-label={`${PLACES[key].name}: ${PLACES[key].tag}`} aria-pressed={place === key} onClick={() => setPlace(key)}>
            {PLACES[key].icon}
            <b>{PLACES[key].name}</b>
            <small>{PLACES[key].tag}</small>
          </button>
        ))}
        <button type="button" className="deck-tile" aria-label="Decide later: add it before you publish" aria-pressed={place === 'later'} onClick={() => setPlace('later')}>
          <Sparkles />
          <b>Decide later</b>
          <small>Add it before you publish</small>
        </button>
      </div>
      {place && place !== 'later' && (
        <>
          <input
            className="deck-headline deck-headline-sm"
            aria-label="Place name"
            placeholder="Name the spot…"
            maxLength={200}
            value={venue}
            onChange={(e) => setVenue(e.target.value)}
            onKeyDown={onEnter}
          />
          <div className="deck-chips" role="group" aria-label="Place ideas">
            {PLACES[place].ideas.map((idea) => (
              <button key={idea} type="button" className="deck-chip" aria-pressed={venue === idea} onClick={() => setVenue(idea)}>
                {idea}
              </button>
            ))}
          </div>
        </>
      )}
    </div>,

    <div key="extras" className="deck-stack">
      <div className="deck-grid deck-extras" role="group" aria-label="Extras">
        {EXTRAS.map((extra) => {
          const on = extras.includes(extra);
          return (
            <button
              key={extra}
              type="button"
              className="deck-sticker"
              aria-pressed={on}
              onClick={() => setExtras((prev) => (prev.includes(extra) ? prev.filter((x) => x !== extra) : [...prev, extra]))}
            >
              {on ? <Check /> : <Plus />}
              {extra}
            </button>
          );
        })}
      </div>
      <input
        className="deck-headline deck-headline-sm"
        aria-label="A note for your guests"
        placeholder="Add a line in your own words…"
        maxLength={1000}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      {organizationName && (
        <div className="deck-grid deck-scope" role="group" aria-label="Where should it live?">
          <button type="button" className="deck-tile" aria-pressed={scope === 'personal'} onClick={() => setScope('personal')}>
            <UserRound />
            <b>My events</b>
            <small>Just on your dashboard</small>
          </button>
          <button type="button" className="deck-tile" aria-pressed={scope === 'organization'} onClick={() => setScope('organization')}>
            <Building2 />
            <b>{organizationName}</b>
            <small>On your organization’s portal</small>
          </button>
        </div>
      )}
    </div>,
  ];

  return (
    <div className="event-deck">
      <div ref={deck} className="deck-main">
        <ol className="deck-steps" aria-label="Steps">
          {STEPS.map((name, i) => (
            <li key={name}>
              <button type="button" aria-current={i === step ? 'step' : undefined} className={cx(i < step && 'is-done')} onClick={() => go(i)}>
                <span>{i + 1}</span>
                {name}
              </button>
            </li>
          ))}
        </ol>
        <div key={step} className="deck-card">
          <h3 ref={question} tabIndex={-1}>
            {QUESTIONS[step]}
          </h3>
          {cards[step]}
        </div>
        <div className="deck-nav">
          {step > 0 && (
            <button type="button" className="deck-back" onClick={() => go(step - 1)}>
              <ArrowLeft /> Back
            </button>
          )}
          {step < LAST && (
            <button type="button" className="deck-next" onClick={() => go(step + 1)}>
              {step === 0 && !kind ? 'Skip' : 'Next'} <ArrowRight />
            </button>
          )}
        </div>
      </div>

      <aside className="deck-ticket" aria-label="Your event so far">
        <button type="button" className="deck-ticket-art" onClick={() => go(0)} aria-label={`Kind: ${kind?.name ?? 'not chosen yet'}. Change`}>
          <img src={kind?.image ?? '/landing/sunset.webp'} alt="" />
          <span style={{ background: kind?.accent ?? '#f6db78', color: inkOn(kind?.accent ?? '#f6db78') }}>{kind?.name ?? 'Your event'}</span>
        </button>
        <div className="deck-ticket-body">
          <button type="button" className={cx('deck-ticket-title', !title.trim() && 'is-empty')} onClick={() => go(1)}>
            {title.trim() || 'Name me'}
          </button>
          <button type="button" className={cx(!day && 'is-empty')} onClick={() => go(2)}>
            <CalendarDays />
            {day ? fromKey(day).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : 'Pick a day'}
          </button>
          <button type="button" onClick={() => go(2)}>
            <Clock3 />
            {clock(start)} – {clock(start + length)}
          </button>
          <button type="button" className={cx(!(venue.trim() && place !== 'later') && 'is-empty')} onClick={() => go(3)}>
            <MapPin />
            {place !== 'later' && venue.trim() ? venue.trim() : 'Place to be decided'}
          </button>
          {description && (
            <button type="button" className="deck-ticket-note" onClick={() => go(4)}>
              {description}
            </button>
          )}
        </div>
        <div className="deck-ticket-stub">
          <Button variant="cue" size="lg" busy={busy} disabled={!ready} onClick={() => void create()}>
            Create event <ArrowRight className="size-4" />
          </Button>
          <p>{ready ? 'You’ll review the guest page before publishing.' : !title.trim() ? 'Give it a name to continue.' : 'Pick a day to continue.'}</p>
          {error && <ErrorNote error={error} />}
        </div>
      </aside>
    </div>
  );
}

function DayFace({ date }: { date: Date }) {
  return (
    <>
      <small>{date.toLocaleDateString('en-GB', { weekday: 'short' })}</small>
      <b>{date.getDate()}</b>
      <small>{date.toLocaleDateString('en-GB', { month: 'short' })}</small>
    </>
  );
}
