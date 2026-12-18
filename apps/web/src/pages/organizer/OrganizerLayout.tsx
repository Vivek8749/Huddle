import type { ClientConfig, OrganizerOrgView } from '@huddle/contracts';
import { ExternalLink, LogOut, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, Outlet } from 'react-router';
import { OrgLogo } from '../../components/Brand';
import { Logo } from '../../components/Logo';
import { Badge, Button, ErrorNote, Spinner } from '../../components/ui';
import { currentEmail, isSignedIn, signIn, signOut } from '../../lib/auth';
import { api } from '../../lib/api';
import { loadConfig } from '../../lib/config';
import type { OrgContext } from './org/context';
import { OrgSetup } from './org/OrgSetup';

export function OrganizerLayout() {
  const [state, setState] = useState<'checking' | 'ready' | Error>('checking');
  const [config, setConfig] = useState<ClientConfig | null>(null);
  const [orgView, setOrgView] = useState<OrganizerOrgView | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const cfg = await loadConfig();
        setConfig(cfg);
        if (!(await isSignedIn())) {
          await signIn(window.location.pathname);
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

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1400px] items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Logo to="/app" />
            {org && (
              <Link
                to="/app/organization"
                className="hidden min-w-0 items-center gap-2 rounded-xl border-l border-slate-200 py-1 pr-2 pl-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 sm:flex"
                title="Organization settings"
              >
                <OrgLogo name={org.name} palette={org.palette} size="sm" />
                <span className="truncate">{org.name}</span>
              </Link>
            )}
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
            {config && (
              <Badge tone="violet" className="hidden sm:inline-flex">
                <Sparkles className="size-3" /> AI: {config.ai.provider}
              </Badge>
            )}
            <span className="hidden text-sm text-slate-500 md:inline">
              {config?.authMode === 'dev' ? 'Local dev organizer' : currentEmail()}
            </span>
            <Button variant="ghost" size="sm" icon={<LogOut className="size-4" />} onClick={() => void signOut()}>
              Sign out
            </Button>
          </div>
        </div>
      </header>
      <main className="flex-1">
        {org ? (
          <Outlet context={{ orgView: { ...orgView, organization: org }, setOrgView } satisfies OrgContext} />
        ) : (
          <OrgSetup onReady={setOrgView} />
        )}
      </main>
    </div>
  );
}
