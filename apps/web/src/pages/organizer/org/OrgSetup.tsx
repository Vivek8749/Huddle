/** First run for an organizer: create an organization (and its portal address) or join a teammate's. */
import type { OrganizerOrgView, Palette } from '@huddle/contracts';
import { Building2, KeyRound } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { PalettePicker } from '../../../components/Brand';
import { Button, ErrorNote, useToast } from '../../../components/ui';
import { api } from '../../../lib/api';
import { loadConfig } from '../../../lib/config';
import { useLoad } from '../../../lib/hooks';
import { slugify } from '../../../lib/links';
import { EventPicker, usePersonalEvents } from './PortalEvents';

export function OrgSetup({ onReady }: { onReady: (view: OrganizerOrgView) => void }) {
  return (
    <div className="huddle-dashboard huddle-column">
      <header className="org-hero">
        <div>
          <p className="hd-eyebrow">BETTER TOGETHER</p>
          <h1>Set up your organization</h1>
          <p>Your club, department or company gets its own portal listing every event you publish. Teammates join with a code and manage events together.</p>
        </div>
      </header>
      <div className="org-grid">
        <CreateForm onReady={onReady} />
        <JoinForm onReady={onReady} />
      </div>
    </div>
  );
}

function CreateForm({ onReady }: { onReady: (view: OrganizerOrgView) => void }) {
  const toast = useToast();
  const { personal } = usePersonalEvents();
  const { data: config } = useLoad(loadConfig, []);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [tagline, setTagline] = useState('');
  const [palette, setPalette] = useState<Palette>('frost');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const effectiveSlug = slugEdited ? slug : slugify(name);
  const chosen = personal.filter((e) => !skipped.includes(e.id)).map((e) => e.id);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const view = await api.createOrg({ name, slug: effectiveSlug, tagline, palette });
      // The organization exists now. If this part fails, its settings page offers the same events again.
      if (chosen.length) await api.addOrgEvents(chosen).catch(() => toast('Your events couldn’t be added to the portal. Try again below.', 'error'));
      onReady(view);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="org-panel">
      <h2>
        <Building2 aria-hidden /> Create an organization
      </h2>
      <div>
        <label htmlFor="org-name">Name</label>
        <input id="org-name" required minLength={2} maxLength={80} placeholder="e.g. Student Activities Council" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div>
        <label htmlFor="org-slug">Portal address</label>
        <div className="org-address">
          <span>{config?.publicBaseUrl.replace(/^https?:\/\//, '')}/</span>
          <input
            id="org-slug"
            required
            pattern="[a-z0-9]([a-z0-9]|-){1,38}[a-z0-9]"
            title="3-40 lowercase letters, numbers or dashes"
            value={effectiveSlug}
            onChange={(e) => {
              setSlugEdited(true);
              setSlug(e.target.value.toLowerCase());
            }}
          />
        </div>
        <p className="org-hint">It can’t be changed later, so links keep working.</p>
      </div>
      <div>
        <label htmlFor="org-tagline">Tagline (optional)</label>
        <input id="org-tagline" maxLength={140} placeholder="e.g. Campus life, all year round" value={tagline} onChange={(e) => setTagline(e.target.value)} />
      </div>
      <div>
        <p className="org-label">Brand colours</p>
        <PalettePicker value={palette} onChange={setPalette} />
      </div>
      {personal.length > 0 && (
        <div>
          <p className="org-label">Put these events on the portal</p>
          <EventPicker events={personal} skipped={skipped} onChange={setSkipped} />
          <p className="org-hint">Guests see the live ones. Teammates who join can manage them all.</p>
        </div>
      )}
      {error && <ErrorNote error={error} />}
      <Button type="submit" className="org-main" busy={busy} disabled={name.trim().length < 2 || effectiveSlug.length < 3}>
        Create organization
      </Button>
    </form>
  );
}

function JoinForm({ onReady }: { onReady: (view: OrganizerOrgView) => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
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
    <form onSubmit={submit} className="org-panel">
      <h2>
        <KeyRound aria-hidden /> Join your team
      </h2>
      <p>Ask the organization’s owner for its join code. You’ll see and manage the same events.</p>
      <div>
        <label htmlFor="join-code">Join code</label>
        <input
          id="join-code"
          className="org-join"
          required
          maxLength={8}
          placeholder="K7QM2XPA"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
        />
      </div>
      {error && <ErrorNote error={error} />}
      <Button type="submit" className="org-main" busy={busy} disabled={code.length !== 8}>
        Join organization
      </Button>
    </form>
  );
}
