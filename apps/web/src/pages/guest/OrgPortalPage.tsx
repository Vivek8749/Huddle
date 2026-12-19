/**
 * An organization's public portal, like a company's careers site: every published event
 * in one branded place, with search and a helper assistant that knows all of them.
 */
import { type EventCard, formatRange, PALETTE_COLORS, type PublicOrgView } from '@huddle/contracts';
import { CalendarDays, ChevronRight, Globe, Mail, MapPin, MessageCircleQuestion, Search } from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { AskAssistant } from '../../components/AskAssistant';
import { brandVars, OrgLogo } from '../../components/Brand';
import { Spinner } from '../../components/ui';
import { ApiError, api } from '../../lib/api';
import { useLoad } from '../../lib/hooks';
import { eventPath } from '../../lib/links';
import { NotFound } from '../NotFound';
import '@fontsource/anton/latin-400.css';
import '@fontsource-variable/dm-sans/index.css';
import './org-portal.css';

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
  const titles = new Map(data.events.map((e) => [e.slug, e.title]));

  return (
    <PortalView view={data} onAsk={() => setAskOpen(true)}>
      <AskAssistant
        key={org.slug}
        page={{ kind: 'orgs', slug: org.slug }}
        title={`Ask ${org.name}`}
        subtitle="About any of these events"
        starters={["What's coming up next?", 'Which events have step-free access?', 'How do I register?']}
        ask={(q, history) => api.askOrg(org.slug, q, history)}
        linkFor={(slug) => (titles.has(slug) ? { title: titles.get(slug)!, href: eventPath(slug, org.slug) } : null)}
        accent={PALETTE_COLORS[org.palette].accent}
        open={askOpen}
        onOpenChange={setAskOpen}
      />
    </PortalView>
  );
}

/** The portal itself, also shown to organizers as a preview while they edit it. */
export function PortalView({ view, onAsk, children }: { view: PublicOrgView; onAsk?: () => void; children?: ReactNode }) {
  const org = view.organization;
  return (
    <div className="org-portal" style={brandVars(org.palette)}>
      <header className="op-hero">
        <div className="op-wrap">
          <div className="op-brand">
            <OrgLogo name={org.name} palette={org.palette} size="lg" />
            <div>
              <p className="op-eyebrow">Events</p>
              <h1>{org.name}</h1>
            </div>
          </div>
          {org.tagline && <p className="op-tagline">{org.tagline}</p>}
          <div className="op-actions">
            <button type="button" onClick={onAsk}>
              <MessageCircleQuestion aria-hidden /> Ask about our events
            </button>
            {org.website && (
              <a href={org.website} target="_blank" rel="noreferrer">
                <Globe aria-hidden /> {hostOf(org.website)}
              </a>
            )}
            {org.contactEmail && (
              <a href={`mailto:${org.contactEmail}`}>
                <Mail aria-hidden /> {org.contactEmail}
              </a>
            )}
          </div>
        </div>
      </header>

      <main className="op-wrap op-main">
        <EventList view={view} />
        <aside className="op-side">
          {org.about && (
            <section className="op-note">
              <h2>About {org.name}</h2>
              <p>{org.about}</p>
            </section>
          )}
          <section className="op-note is-butter">
            <h2>Always current</h2>
            <p>Each event has one link. If plans change, that page changes too, and registered guests get a notice.</p>
          </section>
        </aside>
      </main>

      <footer className="op-foot">
        {org.name} events · Powered by <Link to="/">Huddle</Link>
      </footer>

      {children}
    </div>
  );
}

/** An organizer may be halfway through typing the address in the preview. */
function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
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
      <div className="op-bar">
        <h2 id="events-heading">{tab === 'upcoming' ? 'Upcoming events' : 'Past events'}</h2>
        <div className="op-tabs" role="tablist" aria-label="Which events to show">
          {(['upcoming', 'past'] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
              {t === 'upcoming' ? 'Upcoming' : 'Past'}
              {t === 'past' && pastCount > 0 ? ` · ${pastCount}` : ''}
            </button>
          ))}
        </div>
      </div>

      <label className="op-search">
        <span className="sr-only">Search events</span>
        <Search aria-hidden />
        <input placeholder="Search by name, venue or host" value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>

      {filtered.length > 0 ? (
        <ul className="op-list">
          {filtered.map((e) => (
            <li key={e.slug}>
              <EventRow event={e} orgSlug={view.organization.slug} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="op-empty">
          <CalendarDays aria-hidden />
          <b>{query ? 'No events match your search' : tab === 'past' ? 'No past events' : 'No upcoming events yet'}</b>
          <p>{query ? 'Try a different word.' : tab === 'past' ? 'Finished events will be listed here.' : 'Check back soon.'}</p>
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
    <Link to={eventPath(e.slug, orgSlug)} className="op-event">
      <div className="op-date" style={{ backgroundImage: `linear-gradient(135deg, ${c.bg}, ${c.bg2})`, color: c.ink }} aria-hidden>
        <span style={{ color: c.accent }}>{monthName}</span>
        <b>{Number(day)}</b>
      </div>
      <div className="op-info">
        <div className="op-title">
          <h3>{e.title}</h3>
          {e.lastUpdate && !e.past && <span className="op-tag is-updated">Updated</span>}
          {e.registrationOpen && !e.past && <span className="op-tag">Registration open</span>}
        </div>
        {e.tagline && <p className="op-line">{e.tagline}</p>}
        <p className="op-meta">
          <span>
            <CalendarDays aria-hidden /> {formatRange(e.startsAt, e.endsAt)}
          </span>
          {e.venues[0] && (
            <span>
              <MapPin aria-hidden /> {e.venues.slice(0, 2).join(' · ')}
              {e.venues.length > 2 ? ` +${e.venues.length - 2}` : ''}
            </span>
          )}
        </p>
        {e.lastUpdate && !e.past && <p className="op-latest">Latest: {e.lastUpdate.headline}</p>}
      </div>
      <ChevronRight className="op-go" aria-hidden />
    </Link>
  );
}
