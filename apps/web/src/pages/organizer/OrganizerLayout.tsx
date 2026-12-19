import type { OrganizerOrgView } from '@huddle/contracts';
import { Building2, ExternalLink, LogOut } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router';
import { OrgLogo } from '../../components/Brand';
import { Button, ErrorNote, Spinner } from '../../components/ui';
import { currentEmail, isSignedIn, signIn, signOut } from '../../lib/auth';
import { api } from '../../lib/api';
import { loadConfig } from '../../lib/config';
import type { OrgContext } from './org/context';
import './studio/studio.css';

export function OrganizerLayout() {
  const [state, setState] = useState<'checking' | 'ready' | Error>('checking');
  const [orgView, setOrgView] = useState<OrganizerOrgView | null>(null);
  const [designDirty, setDesignDirty] = useState(false);
  const location = useLocation();
  const isEventRoute = /^\/app\/events\/[^/]+/.test(location.pathname);

  useEffect(() => {
    (async () => {
      try {
        await loadConfig();
        if (!(await isSignedIn())) {
          await signIn(window.location.pathname + window.location.search);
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
          className={`flex w-full min-w-0 items-center justify-between gap-4 ${isEventRoute ? 'h-11 px-4 sm:px-5' : 'huddle-column h-14'}`}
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
            <Link
              to="/app/organization"
              onClick={guardNavigation}
              className="hidden min-w-0 items-center gap-2 rounded-xl border-l border-[#32142f22] py-1 pr-2 pl-3 text-sm font-semibold text-[#32142f] hover:bg-[#f6db782e] sm:flex"
              title="Organization settings"
            >
              {org ? (
                <OrgLogo name={org.name} palette={org.palette} size="sm" />
              ) : (
                <Building2 className="size-5 text-[#fa461f]" />
              )}
              <span className="truncate">{org?.name ?? 'Organization'}</span>
            </Link>
          </div>
          <div className="flex items-center gap-3">
            {orgView.portalUrl && (
              <a
                href={orgView.portalUrl}
                target="_blank"
                rel="noreferrer"
                className="hidden items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 lg:inline-flex"
              >
                <ExternalLink className="size-3.5" /> Public portal
              </a>
            )}
            <span className="hidden max-w-48 truncate text-sm text-[#755e70] md:inline">{currentEmail()}</span>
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
              Sign out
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
