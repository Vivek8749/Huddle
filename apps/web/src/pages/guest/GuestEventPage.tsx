import type { PublicEventView } from '@huddle/contracts';
import { PALETTE_COLORS, type PublicOrganization } from '@huddle/contracts';
import { Accessibility, ChevronLeft, Megaphone, Pause, Radio, Volume2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { AskAssistant } from '../../components/AskAssistant';
import { OrgLogo } from '../../components/Brand';
import { SitePage } from '../../components/site/SitePage';
import { Button, Spinner, useToast } from '../../components/ui';
import { announcementUrl, ApiError, api } from '../../lib/api';
import { timeAgo, useInterval, useLoad, useNow } from '../../lib/hooks';
import { eventPath, orgPath } from '../../lib/links';
import { NotFound } from '../NotFound';
import { RegisterTicket } from './RegisterTicket';

const POLL_MS = 20_000;

/** The one link guests keep. Polls for new versions and points out what changed. */
export function GuestEventPage() {
  const { slug = '' } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const now = useNow();
  const { data: view, setData, error, loading, reload } = useLoad(() => api.publicEvent(slug), [slug]);
  const [flashKey, setFlashKey] = useState(0);
  const versionRef = useRef<number | null>(null);

  useEffect(() => {
    if (!view) return;
    if (versionRef.current !== null && view.version > versionRef.current) {
      toast('This page was just updated. Changes are highlighted.', 'info');
      setFlashKey((k) => k + 1);
    }
    versionRef.current = view.version;
    document.title = `${view.details.title} · Huddle`;
  }, [view, toast]);

  // One canonical address per event: /<organization>/<event>. Old /e/<slug> links and
  // mistyped organization names land on it.
  const canonical = view ? eventPath(view.slug, view.organization?.slug) : null;
  useEffect(() => {
    if (canonical && location.pathname !== canonical) navigate(`${canonical}${location.hash}`, { replace: true });
  }, [canonical, location.pathname, location.hash, navigate]);

  // Content loads after the browser tries to follow the #hash, so jump once it exists.
  const loaded = Boolean(view);
  useEffect(() => {
    if (!loaded || !window.location.hash) return;
    document.getElementById(decodeURIComponent(window.location.hash.slice(1)))?.scrollIntoView();
  }, [loaded]);

  useInterval(() => {
    api.publicEvent(slug).then(setData).catch(() => {});
  }, POLL_MS);

  if (loading) return <Spinner />;
  if (error) {
    return error instanceof ApiError && error.status === 404 ? <NotFound message="This event isn’t available. It may not be published yet." /> : <NotFound message={error.message} />;
  }
  if (!view) return null;

  const update = view.lastUpdate;
  const registerHref = view.details.registration.enabled ? '#register' : null;
  return (
    <>
      <SitePage
        details={view.details}
        site={view.site}
        media={view.media}
        top={view.organization && <OrgBar org={view.organization} />}
        liveLabel={`Live page · updated ${timeAgo(view.updatedAt, now)}`}
        registerHref={registerHref}
        banner={update && <UpdateBanner view={view} key={`banner-${flashKey}`} />}
        bodyKey={flashKey}
        highlight={update ? { sessionIds: update.sessionIds, locationIds: update.locationIds } : undefined}
        ticket={<RegisterTicket view={view} onRegistered={() => void reload(true)} />}
        bottom={
          <footer className="border-t border-current/10 py-8 text-center text-xs opacity-70">
            <Radio className="mr-1 inline size-3.5" /> This page updates itself. Version {view.version}. Powered by{' '}
            <Link to="/" className="font-semibold underline-offset-2 hover:underline">
              Huddle
            </Link>
          </footer>
        }
      />
      <AskAssistant
        key={view.slug}
        page={{ kind: 'events', slug: view.slug }}
        title="Ask about this event"
        subtitle={view.details.title}
        starters={['Where do I enter?', 'Is there step-free access?', 'What time does it start?']}
        ask={(q, history) => api.askEvent(view.slug, q, history)}
        accent={view.site.custom?.on ? view.site.custom.colors.accent : view.site.theme === 'classic' ? PALETTE_COLORS[view.details.invitation.palette].accent : view.site.accent}
      />
    </>
  );
}

function OrgBar({ org }: { org: PublicOrganization }) {
  return (
    <nav className="border-b border-slate-200 bg-white" aria-label="Organization">
      <div className="mx-auto flex max-w-5xl items-center gap-3 px-5 py-2.5 sm:px-8">
        <Link to={orgPath(org.slug)} className="flex min-w-0 items-center gap-2.5 text-sm font-semibold text-slate-800 hover:underline">
          <OrgLogo name={org.name} palette={org.palette} size="sm" />
          <span className="truncate">{org.name}</span>
        </Link>
        <Link to={orgPath(org.slug)} className="ml-auto inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800">
          <ChevronLeft className="size-3.5" aria-hidden /> All events
        </Link>
      </div>
    </nav>
  );
}

function UpdateBanner({ view }: { view: PublicEventView }) {
  const u = view.lastUpdate!;
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);

  function toggle() {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) audio.pause();
    else void audio.play();
  }

  return (
    <div className="border-b border-cue-100 bg-cue-50">
      <div className="mx-auto flex max-w-5xl flex-wrap items-start gap-4 px-5 py-5 sm:px-8" role="status">
        <Megaphone className="mt-1 size-6 shrink-0 text-cue-600" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold tracking-wider text-cue-700 uppercase">Latest update · {timeAgo(u.at)}</p>
          <p className="mt-1 text-lg font-semibold text-slate-900">{u.headline}</p>
          <p className="mt-1 text-slate-700">{u.guestMessage}</p>
          {u.accessibilityNote && (
            <p className="mt-2 flex gap-2 text-sm text-sky-900">
              <Accessibility className="mt-0.5 size-4 shrink-0" aria-hidden /> {u.accessibilityNote}
            </p>
          )}
        </div>
        {view.features.audio && (
          <>
            <audio
              ref={audioRef}
              src={announcementUrl(view.slug, view.version)}
              preload="none"
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onEnded={() => setPlaying(false)}
            />
            <Button variant="secondary" size="sm" icon={playing ? <Pause className="size-4" /> : <Volume2 className="size-4" />} onClick={toggle}>
              {playing ? 'Pause' : 'Listen'}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
