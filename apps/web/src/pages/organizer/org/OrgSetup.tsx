/** First run for an organizer: create an organization (and its portal address) or join a teammate's. */
import type { OrganizerOrgView, Palette } from '@huddle/contracts';
import { Building2, KeyRound } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { PalettePicker } from '../../../components/Brand';
import { Button, ErrorNote } from '../../../components/ui';
import { api } from '../../../lib/api';
import { slugify } from '../../../lib/links';

export function OrgSetup({ onReady }: { onReady: (view: OrganizerOrgView) => void }) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <h1 className="font-display text-3xl font-bold">Set up your organization</h1>
      <p className="mt-2 max-w-2xl text-slate-600">
        Your club, department or company gets its own events portal, with every event you publish listed in one place, like a
        careers site for your events. Teammates join with a code and manage events together.
      </p>
      <div className="mt-8 grid gap-6 md:grid-cols-[1.4fr_1fr]">
        <CreateForm onReady={onReady} />
        <JoinForm onReady={onReady} />
      </div>
    </div>
  );
}

function CreateForm({ onReady }: { onReady: (view: OrganizerOrgView) => void }) {
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [tagline, setTagline] = useState('');
  const [palette, setPalette] = useState<Palette>('frost');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const effectiveSlug = slugEdited ? slug : slugify(name);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onReady(await api.createOrg({ name, slug: effectiveSlug, tagline, palette }));
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card space-y-4 p-6">
      <h2 className="flex items-center gap-2 font-semibold">
        <Building2 className="size-5 text-cue-600" aria-hidden /> Create an organization
      </h2>
      <div>
        <label className="label" htmlFor="org-name">
          Name
        </label>
        <input id="org-name" className="input" required minLength={2} maxLength={80} placeholder="e.g. Student Activities Council" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div>
        <label className="label" htmlFor="org-slug">
          Portal address
        </label>
        <div className="flex items-center rounded-xl border border-slate-300 bg-white focus-within:border-slate-500 focus-within:ring-2 focus-within:ring-slate-900/10">
          <span className="truncate pl-3 text-sm text-slate-400">{window.location.host}/</span>
          <input
            id="org-slug"
            className="min-w-0 flex-1 rounded-r-xl bg-transparent py-2 pr-3 text-sm outline-none"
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
        <p className="mt-1 text-xs text-slate-500">Guests find all your events here. It can’t be changed later, so links keep working.</p>
      </div>
      <div>
        <label className="label" htmlFor="org-tagline">
          Tagline (optional)
        </label>
        <input id="org-tagline" className="input" maxLength={140} placeholder="e.g. Campus life, all year round" value={tagline} onChange={(e) => setTagline(e.target.value)} />
      </div>
      <div>
        <p className="label">Brand colours</p>
        <PalettePicker value={palette} onChange={setPalette} />
      </div>
      {error && <ErrorNote error={error} />}
      <Button type="submit" variant="cue" busy={busy} disabled={name.trim().length < 2 || effectiveSlug.length < 3}>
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
    <form onSubmit={submit} className="card h-fit space-y-4 p-6">
      <h2 className="flex items-center gap-2 font-semibold">
        <KeyRound className="size-5 text-cue-600" aria-hidden /> Join your team
      </h2>
      <p className="text-sm text-slate-600">Ask the organization’s owner for its join code. You’ll see and manage the same events.</p>
      <div>
        <label className="label" htmlFor="join-code">
          Join code
        </label>
        <input
          id="join-code"
          className="input font-mono tracking-widest uppercase"
          required
          maxLength={8}
          placeholder="K7QM2XPA"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
        />
      </div>
      {error && <ErrorNote error={error} />}
      <Button type="submit" variant="secondary" busy={busy} disabled={code.length !== 8}>
        Join organization
      </Button>
    </form>
  );
}
