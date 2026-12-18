/** Event page content, shared by the organizer's preview and the public guest page. */
import { type EventDetails, formatDate, formatRange, formatTime, type Location, PALETTE_COLORS, type SiteSection } from '@huddle/contracts';
import { Accessibility, CalendarDays, DoorOpen, Info, MapPin, Snowflake, Sun, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { cx } from './ui';

export interface Highlight {
  sessionIds: string[];
  locationIds: string[];
}

/** Class names a theme uses for the page body. See components/site/themes.ts. */
export interface Skin {
  card: string;
  title: string;
  text: string;
  muted: string;
  heading: string;
  note: string;
  access: string;
  pill: string;
  /** Optional colour per venue (Summit colour-codes tracks and venues). */
  venueColors?: boolean;
}

export const CLASSIC_SKIN: Skin = {
  card: 'rounded-2xl border border-slate-200 bg-white',
  title: 'text-slate-900',
  text: 'text-slate-700',
  muted: 'text-slate-500',
  heading: 'font-display text-2xl font-bold',
  note: 'rounded-xl bg-white ring-1 ring-slate-200',
  access: 'bg-sky-50 text-sky-900',
  pill: 'bg-slate-100 text-slate-700',
};

const VENUE_COLORS = ['#2563eb', '#db2777', '#059669', '#d97706', '#7c3aed', '#0891b2'];

export function EventHero({ details, children }: { details: EventDetails; children?: ReactNode }) {
  const c = PALETTE_COLORS[details.invitation.palette];
  return (
    <header
      className="relative overflow-hidden"
      style={{ backgroundImage: `linear-gradient(135deg, ${c.bg} 0%, ${c.bg2} 100%)`, color: c.ink }}
    >
      <Sparkles color={c.accent} />
      <div className="relative mx-auto max-w-5xl px-5 pt-10 pb-12 sm:px-8 sm:pt-14 sm:pb-16">
        {children}
        <p className="mt-6 text-xs font-semibold tracking-[0.2em] uppercase" style={{ color: c.accent }}>
          {details.hostName || 'You’re invited'}
        </p>
        <h1 className="mt-2 font-display text-4xl leading-tight font-bold sm:text-5xl">{details.title}</h1>
        {details.tagline && (
          <p className="mt-3 max-w-2xl text-lg" style={{ color: c.muted }}>
            {details.tagline}
          </p>
        )}
        <HeroFacts details={details} accent={c.accent} />
      </div>
    </header>
  );
}

export function HeroFacts({ details, accent, className }: { details: EventDetails; accent?: string; className?: string }) {
  return (
    <div className={cx('mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm font-medium', className)}>
      <span className="inline-flex items-center gap-2">
        <CalendarDays className="size-4" style={{ color: accent }} aria-hidden />
        {formatRange(details.startsAt, details.endsAt)}
      </span>
      {details.locations[0] && (
        <span className="inline-flex items-center gap-2">
          <MapPin className="size-4" style={{ color: accent }} aria-hidden />
          {details.locations[0].name}
        </span>
      )}
    </div>
  );
}

export function Sparkles({ color }: { color: string }) {
  const dots = Array.from({ length: 28 }, (_, i) => ({
    x: (i * 37) % 100,
    y: (i * 53) % 100,
    r: 1 + ((i * 7) % 3),
    o: 0.15 + ((i * 11) % 5) / 20,
  }));
  return (
    <svg className="pointer-events-none absolute inset-0 size-full" aria-hidden preserveAspectRatio="none">
      {dots.map((d, i) => (
        <circle key={i} cx={`${d.x}%`} cy={`${d.y}%`} r={d.r} fill={color} opacity={d.o} />
      ))}
    </svg>
  );
}

export function EventBody({
  details,
  highlight,
  aside,
  lead,
  skin = CLASSIC_SKIN,
  hidden = [],
}: {
  details: EventDetails;
  highlight?: Highlight;
  aside?: ReactNode;
  /** Shown above the schedule (the photo gallery). */
  lead?: ReactNode;
  skin?: Skin;
  hidden?: SiteSection[];
}) {
  const locations = new Map(details.locations.map((l) => [l.id, l]));
  const venueColor = new Map(details.locations.map((l, i) => [l.id, VENUE_COLORS[i % VENUE_COLORS.length]!]));
  const changedSessions = new Set(highlight?.sessionIds ?? []);
  // A venue is "updated" if it changed itself or a session moved into it.
  const changedLocations = new Set([
    ...(highlight?.locationIds ?? []),
    ...details.sessions.filter((s) => changedSessions.has(s.id)).map((s) => s.locationId),
  ]);
  const sessions = [...details.sessions].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const multiDay = new Set(sessions.map((s) => s.startsAt.slice(0, 10))).size > 1;
  const show = (s: SiteSection) => !hidden.includes(s);
  const flash = 'cue-flash !border-cue-400 ring-2 ring-cue-100';

  return (
    <div className="mx-auto grid max-w-5xl gap-8 px-5 py-10 sm:px-8 lg:grid-cols-[1fr_340px]">
      <div className="min-w-0 space-y-10">
        {details.description && <p className={cx('text-lg leading-relaxed whitespace-pre-line', skin.text)}>{details.description}</p>}

        {lead}

        {show('schedule') && (
          <section aria-labelledby="schedule-heading">
            <h2 id="schedule-heading" className={cx('mb-4', skin.heading)}>
              Schedule
            </h2>
            {sessions.length === 0 ? (
              <p className={skin.muted}>The schedule will appear here.</p>
            ) : (
              <ol className="space-y-3">
                {sessions.map((s, i) => {
                  const place = locations.get(s.locationId);
                  const changed = changedSessions.has(s.id);
                  const newDay = i === 0 || sessions[i - 1]!.startsAt.slice(0, 10) !== s.startsAt.slice(0, 10);
                  const color = skin.venueColors ? venueColor.get(s.locationId) : undefined;
                  return (
                    <li key={s.id}>
                      {newDay && multiDay && <p className={cx('mt-4 mb-2 text-sm font-semibold', skin.muted)}>{formatDate(s.startsAt)}</p>}
                      <div
                        className={cx('flex gap-4 p-4 transition-shadow', skin.card, changed && flash)}
                        style={color ? { borderLeft: `4px solid ${color}` } : undefined}
                      >
                        <div className="w-20 shrink-0 pt-0.5 text-right">
                          <p className={cx('text-sm font-bold', skin.title)}>{formatTime(s.startsAt)}</p>
                          <p className={cx('text-xs', skin.muted)}>{formatTime(s.endsAt)}</p>
                        </div>
                        <div className="min-w-0 flex-1 border-l border-current/10 pl-4">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className={cx('font-semibold', skin.title)}>{s.title}</h3>
                            {changed && <UpdatedBadge />}
                          </div>
                          {place && (
                            <p className={cx('mt-1 inline-flex items-center gap-1.5 text-sm', changed ? 'font-semibold text-cue-600' : skin.text)}>
                              {place.indoor ? <DoorOpen className="size-4" aria-hidden /> : <Sun className="size-4" aria-hidden />}
                              <span style={color && !changed ? { color } : undefined}>{place.name}</span>
                              <span className={cx('text-xs font-normal', skin.muted)}>· {place.indoor ? 'indoors' : 'outdoors'}</span>
                            </p>
                          )}
                          {s.description && <p className={cx('mt-1 text-sm', skin.text)}>{s.description}</p>}
                          {s.host && (
                            <p className={cx('mt-1 inline-flex items-center gap-1 text-xs', skin.muted)}>
                              <Users className="size-3.5" aria-hidden /> {s.host}
                            </p>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        )}

        {show('venues') && details.locations.length > 0 && (
          <section aria-labelledby="venues-heading">
            <h2 id="venues-heading" className={cx('mb-4', skin.heading)}>
              Where to go
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {details.locations.map((l) => (
                <LocationCard
                  key={l.id}
                  location={l}
                  skin={skin}
                  changed={changedLocations.has(l.id)}
                  color={skin.venueColors ? venueColor.get(l.id) : undefined}
                />
              ))}
            </div>
          </section>
        )}

        {show('notes') && details.guestNotes.length > 0 && (
          <section aria-labelledby="notes-heading">
            <h2 id="notes-heading" className={cx('mb-4', skin.heading)}>
              Good to know
            </h2>
            <ul className="space-y-2">
              {details.guestNotes.map((note, i) => (
                <li key={i} className={cx('flex gap-3 p-3 text-sm', skin.note, skin.text)}>
                  <Snowflake className="mt-0.5 size-4 shrink-0 text-[var(--accent,#0ea5e9)]" aria-hidden /> {note}
                </li>
              ))}
            </ul>
          </section>
        )}
        {details.contactEmail && (
          <p className={cx('flex items-center gap-2 text-sm', skin.muted)}>
            <Info className="size-4" aria-hidden /> Questions? Email{' '}
            <a className={cx('font-medium underline', skin.title)} href={`mailto:${details.contactEmail}`}>
              {details.contactEmail}
            </a>
          </p>
        )}
      </div>
      {aside && <aside className="lg:sticky lg:top-16 lg:self-start">{aside}</aside>}
    </div>
  );
}

function UpdatedBadge() {
  return <span className="rounded-full bg-cue-100 px-2 py-0.5 text-xs font-semibold text-cue-700 ring-1 ring-cue-400/40 ring-inset">Updated</span>;
}

function LocationCard({ location: l, changed, skin, color }: { location: Location; changed: boolean; skin: Skin; color?: string }) {
  return (
    <div
      className={cx('p-4', skin.card, changed && 'cue-flash !border-cue-400 ring-2 ring-cue-100')}
      style={color ? { borderTop: `4px solid ${color}` } : undefined}
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className={cx('font-semibold', skin.title)}>{l.name}</h3>
        <span className={cx('shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold', skin.pill)}>{l.indoor ? 'Indoors' : 'Outdoors'}</span>
      </div>
      {changed && (
        <div className="mt-1">
          <UpdatedBadge />
        </div>
      )}
      {l.address && (
        <p className={cx('mt-2 flex gap-2 text-sm', skin.text)}>
          <MapPin className={cx('mt-0.5 size-4 shrink-0', skin.muted)} aria-hidden /> {l.address}
        </p>
      )}
      {l.entrance && (
        <p className={cx('mt-2 flex gap-2 text-sm', skin.text)}>
          <DoorOpen className={cx('mt-0.5 size-4 shrink-0', skin.muted)} aria-hidden />
          <span>
            <span className={cx('font-medium', skin.title)}>Entrance:</span> {l.entrance}
          </span>
        </p>
      )}
      {l.accessibility.length > 0 && (
        <div className={cx('mt-3 rounded-xl p-3', skin.access)}>
          <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold tracking-wide uppercase opacity-90">
            <Accessibility className="size-4" aria-hidden /> Access
          </p>
          <ul className="space-y-1 text-sm">
            {l.accessibility.map((a, i) => (
              <li key={i}>• {a}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
