/**
 * An organization's public portal, like a company's careers site: every published event
 * in one branded place, with search and a helper assistant that knows all of them.
 */
import { type EventCard, formatRange, PALETTE_COLORS, type PublicOrgView } from '@huddle/contracts';
import { Bell, CalendarDays, ChevronRight, Globe, Mail, MapPin, MessageCircleQuestion, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { AskAssistant } from '../../components/AskAssistant';
import { OrgLogo } from '../../components/Brand';
import { Badge, EmptyState, Spinner, cx } from '../../components/ui';
import { ApiError, api } from '../../lib/api';
import { useLoad } from '../../lib/hooks';
import { eventPath } from '../../lib/links';
import { NotFound } from '../NotFound';

export function OrgPortalPage() {
  const { org: orgSlug = '' } = useParams();
  const { data, error, loading } = useLoad(() => api.publicOrg(orgSlug), [orgSlug]);
  const [askOpen, setAskOpen] = useState(false);

  useEffect(() => {
    if (data) document.title = `${data.organization.name} · Events`;
  }, [data]);

  if (loading) return <Spinner />;
  if (error) {
    return error instanceof ApiError && error.status === 404 ? <NotFound message="There’s no organization at this address." /> : <NotFound message={error.message} />;
  }
  if (!data) return null;

  const { organization: org } = data;
  const c = PALETTE_COLORS[org.palette];
  const titles = new Map(data.events.map((e) => [e.slug, e.title]));

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="relative overflow-hidden" style={{ backgroundImage: `linear-gradient(135deg, ${c.bg} 0%, ${c.bg2} 100%)`, color: c.ink }}>
        <div className="relative mx-auto max-w-6xl px-5 pt-8 pb-12 sm:px-8 sm:pt-10 sm:pb-16">
          <div className="flex items-center gap-4">
            <OrgLogo name={org.name} palette={org.palette} size="lg" />
            <div className="min-w-0">
              <p className="text-xs font-semibold tracking-[0.2em] uppercase" style={{ color: c.accent }}>
                Events
              </p>
              <h1 className="font-display text-3xl leading-tight font-bold sm:text-4xl">{org.name}</h1>
            </div>
          </div>
          {org.tagline && (
            <p className="mt-4 max-w-2xl text-lg" style={{ color: c.muted }}>
              {org.tagline}
            </p>
          )}
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setAskOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 hover:bg-slate-100"
            >
              <MessageCircleQuestion className="size-4" aria-hidden /> Ask about our events
            </button>
            {org.website && (
              <a href={org.website} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm font-medium hover:underline" style={{ color: c.muted }}>
                <Globe className="size-4" aria-hidden /> {new URL(org.website).host}
              </a>
            )}
            {org.contactEmail && (
              <a href={`mailto:${org.contactEmail}`} className="inline-flex items-center gap-1.5 text-sm font-medium hover:underline" style={{ color: c.muted }}>
                <Mail className="size-4" aria-hidden /> {org.contactEmail}
              </a>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-8 px-5 py-10 sm:px-8 lg:grid-cols-[1fr_300px]">
        <EventList view={data} />
        <aside className="space-y-4">
          {org.about && (
            <section className="card p-5">
              <h2 className="font-semibold">About {org.name}</h2>
              <p className="mt-2 text-sm whitespace-pre-line text-slate-600">{org.about}</p>
            </section>
          )}
          <section className="card p-5 text-sm text-slate-600">
            <p className="flex items-center gap-2 font-semibold text-slate-900">
              <Bell className="size-4 text-cue-600" aria-hidden /> Always current
            </p>
            <p className="mt-2">Each event has one link. If plans change, that page changes too, and registered guests get a notice.</p>
          </section>
        </aside>
      </main>

      <footer className="border-t border-slate-200 py-8 text-center text-xs text-slate-500">
        {org.name} events · Powered by{' '}
        <Link to="/" className="font-semibold text-slate-700">
          Huddle
        </Link>
      </footer>

      <AskAssistant
        title={`Ask ${org.name}`}
        subtitle="About any of these events"
        starters={["What's coming up next?", 'Which events have step-free access?', 'How do I register?']}
        ask={(q, history) => api.askOrg(org.slug, q, history)}
        linkFor={(slug) => (titles.has(slug) ? { title: titles.get(slug)!, href: eventPath(slug, org.slug) } : null)}
        accent={c.accent}
        open={askOpen}
        onOpenChange={setAskOpen}
      />
    </div>
  );
}

function EventList({ view }: { view: PublicOrgView }) {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return view.events.filter(
      (e) => (tab === 'past' ? e.past : !e.past) && (!q || [e.title, e.tagline, e.hostName, ...e.venues].join(' ').toLowerCase().includes(q)),
    );
  }, [view.events, query, tab]);
  const pastCount = view.events.filter((e) => e.past).length;

  return (
    <section aria-labelledby="events-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="events-heading" className="font-display text-2xl font-bold">
          {tab === 'upcoming' ? 'Upcoming events' : 'Past events'}
        </h2>
        <div className="flex rounded-xl bg-slate-200/70 p-1 text-sm font-semibold" role="tablist">
          {(['upcoming', 'past'] as const).map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={cx('rounded-lg px-3 py-1 capitalize', tab === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800')}
            >
              {t}
              {t === 'past' && pastCount > 0 ? ` · ${pastCount}` : ''}
            </button>
          ))}
        </div>
      </div>

      <label className="relative mt-4 block">
        <span className="sr-only">Search events</span>
        <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
        <input className="input pl-10" placeholder="Search by name, venue or host" value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>

      <ul className="mt-4 space-y-3">
        {filtered.map((e) => (
          <li key={e.slug}>
            <EventRow event={e} orgSlug={view.organization.slug} />
          </li>
        ))}
      </ul>
      {filtered.length === 0 && (
        <div className="mt-4">
          <EmptyState icon={<CalendarDays className="size-6" />} title={query ? 'No events match your search' : tab === 'past' ? 'No past events' : 'No upcoming events yet'}>
            {query ? 'Try a different word.' : 'Check back soon.'}
          </EmptyState>
        </div>
      )}
    </section>
  );
}

function EventRow({ event: e, orgSlug }: { event: EventCard; orgSlug: string }) {
  const c = PALETTE_COLORS[e.palette];
  const [, month = '', day = ''] = /^\d{4}-(\d{2})-(\d{2})/.exec(e.startsAt) ?? [];
  const monthName = new Date(2000, Number(month) - 1, 1).toLocaleString('en', { month: 'short' });
  return (
    <Link to={eventPath(e.slug, orgSlug)} className="card group flex items-stretch gap-4 p-4 transition-shadow hover:shadow-md">
      <div
        className="flex w-16 shrink-0 flex-col items-center justify-center rounded-xl text-center"
        style={{ backgroundImage: `linear-gradient(135deg, ${c.bg}, ${c.bg2})`, color: c.ink }}
        aria-hidden
      >
        <span className="text-xs font-semibold uppercase" style={{ color: c.accent }}>
          {monthName}
        </span>
        <span className="font-display text-2xl font-bold">{Number(day)}</span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-semibold text-slate-900 group-hover:underline">{e.title}</h3>
          {e.lastUpdate && !e.past && <Badge tone="amber">Updated</Badge>}
          {e.registrationOpen && !e.past && <Badge tone="green">Registration open</Badge>}
        </div>
        {e.tagline && <p className="mt-0.5 line-clamp-1 text-sm text-slate-600">{e.tagline}</p>}
        <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1">
            <CalendarDays className="size-3.5" aria-hidden /> {formatRange(e.startsAt, e.endsAt)}
          </span>
          {e.venues[0] && (
            <span className="inline-flex items-center gap-1">
              <MapPin className="size-3.5" aria-hidden /> {e.venues.slice(0, 2).join(' · ')}
              {e.venues.length > 2 ? ` +${e.venues.length - 2}` : ''}
            </span>
          )}
        </p>
        {e.lastUpdate && !e.past && <p className="mt-1.5 line-clamp-1 text-xs font-medium text-cue-700">Latest: {e.lastUpdate.headline}</p>}
      </div>
      <ChevronRight className="size-5 shrink-0 self-center text-slate-300 group-hover:text-slate-500" aria-hidden />
    </Link>
  );
}
