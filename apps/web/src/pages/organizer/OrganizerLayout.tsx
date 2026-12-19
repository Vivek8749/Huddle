import type { OrganizerOrgView } from '@huddle/contracts';
import { Globe, House, LogOut, Plus, Ticket, Users } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation } from 'react-router';
import { OrgLogo } from '../../components/Brand';
import { Button, ErrorNote, Spinner } from '../../components/ui';
import { currentEmail, isSignedIn, signIn, signOut } from '../../lib/auth';
import { api } from '../../lib/api';
import { loadConfig } from '../../lib/config';
import type { OrgContext } from './org/context';
import './studio/studio.css';
import './layout.css';

const SETUP = '/app/welcome';
const HISTORY = '/app/history';

const SECTIONS: Array<{ to: string; label: string; icon: ReactNode }> = [
  { to: '/app', label: 'Home', icon: <House aria-hidden /> },
  { to: '/app/team', label: 'Team', icon: <Users aria-hidden /> },
  { to: '/app/portal', label: 'Portal', icon: <Globe aria-hidden /> },
];

export function OrganizerLayout() {
  const [state, setState] = useState<'checking' | 'ready' | Error>('checking');
  const [historyOn, setHistoryOn] = useState(false);
  const [orgView, setOrgView] = useState<OrganizerOrgView | null>(null);
  const [designDirty, setDesignDirty] = useState(false);
  const location = useLocation();
  const isEventRoute = /^\/app\/events\/[^/]+/.test(location.pathname);

  useEffect(() => {
    (async () => {
      try {
        setHistoryOn((await loadConfig()).features.history);
        if (!(await isSignedIn())) {
          // Someone following a teammate's invite is probably new here.
          const invited = new URLSearchParams(window.location.search).has('join');
          await signIn(window.location.pathname + window.location.search, invited ? 'register' : 'login');
          return;
        }
        setOrgView(await api.getOrg());
        setState('ready');
      } catch (err) {
        setState(err as Error);
      }
    })();
  }, []);

  if (state instanceof Error) {
    return (
      <div className="mx-auto max-w-md p-8">
        <ErrorNote error={`Can't reach the Huddle API (${state.message}). Is it running?`} />
      </div>
    );
  }
  if (state === 'checking' || !orgView) return <Spinner label="Checking sign-in…" />;
  const org = orgView.organization;
  // Running events takes an organization, so setting one up comes first. Looking back at events you went to doesn't.
  if (!org && ![SETUP, HISTORY].includes(location.pathname)) return <Navigate to={SETUP} replace state={{ from: location.pathname + location.search + location.hash }} />;
  const guardNavigation = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (!designDirty) return;
    if (!window.confirm('You have unsaved design changes. Leave without saving?')) event.preventDefault();
    else setDesignDirty(false);
  };

  return (
    <div className={`flex flex-col ${isEventRoute ? 'h-dvh min-h-0' : 'min-h-screen'}`}>
      <header className="sticky top-0 z-30 shrink-0 border-b border-[#32142f1a] bg-[#fff9ed]/95 text-[#32142f] shadow-sm backdrop-blur">
        <div
          className={`flex w-full min-w-0 items-center justify-between gap-4 ${isEventRoute ? 'h-11 px-4 sm:px-5' : 'app-header huddle-column min-h-14'}`}
        >
          <div className="flex min-w-0 items-center gap-3">
            <Link
              to="/app"
              onClick={guardNavigation}
              className="inline-flex items-center gap-2"
              aria-label="Huddle home"
            >
              <svg className="huddle-radial-mark" viewBox="0 0 32 32" aria-hidden="true">
                <g transform="rotate(-13 16 16)">
                  {Array.from({ length: 10 }, (_, index) => (
                    <rect
                      key={index}
                      x="14.2"
                      y="1.2"
                      width="3.6"
                      height="9"
                      rx="1.8"
                      fill="currentColor"
                      transform={`rotate(${index * 36} 16 16)`}
                    />
                  ))}
                </g>
              </svg>
              <span className="huddle-wordmark">Huddle</span>
            </Link>
            {org && (
              <Link to="/app" onClick={guardNavigation} className="app-org" title={org.name}>
                <OrgLogo name={org.name} palette={org.palette} size="sm" />
                <span>{org.name}</span>
              </Link>
            )}
          </div>
          {org && !isEventRoute && location.pathname !== SETUP && (
            <nav className="app-nav" aria-label="Organization">
              {SECTIONS.map(({ to, label, icon }) => (
                <NavLink key={to} to={to} end>
                  {icon}
                  {label}
                </NavLink>
              ))}
              <NavLink to="/app/new" className="app-nav__new">
                <Plus aria-hidden />
                New event
              </NavLink>
            </nav>
          )}
          <div className="flex items-center gap-3">
            {historyOn && (org || location.pathname === HISTORY) && (
              <NavLink to={HISTORY} onClick={guardNavigation} className="app-history" aria-label="My event history" title="My event history">
                <Ticket aria-hidden />
              </NavLink>
            )}
            <span className="hidden max-w-40 truncate text-sm text-[#755e70] lg:inline" title={currentEmail() ?? undefined}>{currentEmail()}</span>
            <Button
              variant="ghost"
              size="sm"
              icon={<LogOut className="size-4" />}
              onClick={() => {
                if (designDirty && !window.confirm('You have unsaved design changes. Sign out anyway?')) return;
                setDesignDirty(false);
                void signOut();
              }}
            >
              <span className="whitespace-nowrap max-sm:sr-only">Sign out</span>
            </Button>
          </div>
        </div>
      </header>
      <main className={`flex-1 bg-[#fff2d9] ${isEventRoute ? 'min-h-0' : ''}`}>
        <Outlet context={{ orgView, setOrgView, designDirty, setDesignDirty } satisfies OrgContext} />
      </main>
    </div>
  );
}
