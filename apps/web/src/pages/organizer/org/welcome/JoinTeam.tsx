/** Enter a teammate's code, see whose it is, and join. */
import type { OrganizerOrgView, OrgInviteView } from '@huddle/contracts';
import { ArrowLeft } from 'lucide-react';
import { useEffect, useState } from 'react';
import { brandVars, OrgLogo } from '../../../../components/Brand';
import { Button, ErrorNote } from '../../../../components/ui';
import { api, ApiError } from '../../../../lib/api';

const CODE_LENGTH = 8;

export function JoinTeam({ initialCode, onReady, onBack }: { initialCode: string; onReady: (view: OrganizerOrgView) => void; onBack: () => void }) {
  const [code, setCode] = useState(initialCode);
  const [invite, setInvite] = useState<OrgInviteView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setInvite(null);
    setError(null);
    if (code.length !== CODE_LENGTH) return;
    let current = true;
    api
      .orgInvite(code)
      .then((found) => current && setInvite(found))
      .catch((err: unknown) => {
        if (current) setError(err instanceof ApiError && err.status === 404 ? 'That code doesn’t match any organization. Ask your teammate for the current one.' : (err as Error).message);
      });
    return () => {
      current = false;
    };
  }, [code]);

  async function join() {
    setBusy(true);
    setError(null);
    try {
      onReady(await api.joinOrg(code));
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="event-deck wl-join">
      <div className="deck-stack">
        <p className="deck-hint">Type the 8-character code from your teammate.</p>
        <input
          className="deck-headline wl-code"
          aria-label="Join code"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="K7QM2XPA"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH))}
        />
        {invite && (
          <section className="wl-found" style={brandVars(invite.organization.palette)} aria-label="Organization found">
            <OrgLogo name={invite.organization.name} palette={invite.organization.palette} size="lg" />
            <div>
              <h2>{invite.organization.name}</h2>
              <p>
                {invite.organization.tagline && `${invite.organization.tagline} · `}
                {invite.members === 1 ? '1 organizer' : `${invite.members} organizers`}
              </p>
            </div>
            <Button size="lg" className="org-main" busy={busy} onClick={() => void join()}>
              Join the team
            </Button>
          </section>
        )}
        {error && <ErrorNote error={error} />}
        <div className="deck-nav">
          <button type="button" className="deck-back" onClick={onBack}>
            <ArrowLeft aria-hidden /> I don’t have a code
          </button>
        </div>
      </div>
    </div>
  );
}
