/** Organization settings: the public portal's profile, the join code for teammates, and members. */
import type { OrganizationBody, Palette } from '@huddle/contracts';
import { Copy, ExternalLink, KeyRound, Users } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { OrgLogo, PalettePicker } from '../../../components/Brand';
import { Badge, Button, ErrorNote, useToast } from '../../../components/ui';
import { api } from '../../../lib/api';
import { useOrg } from './context';
import { OrgSetup } from './OrgSetup';

export function OrganizationRoute() {
  const { orgView, setOrgView } = useOrg();
  return orgView.organization ? <OrgSettings /> : <OrgSetup onReady={setOrgView} />;
}

export function OrgSettings() {
  const { orgView, setOrgView } = useOrg();
  const org = orgView.organization;
  if (!org) return null;
  const isOwner = orgView.role === 'owner';
  const toast = useToast();
  const [form, setForm] = useState<OrganizationBody & { palette: Palette }>({
    name: org.name,
    tagline: org.tagline,
    about: org.about,
    contactEmail: org.contactEmail,
    website: org.website,
    palette: org.palette,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setOrgView(await api.updateOrg(form));
      toast('Portal updated', 'success');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function copy(text: string, what: string) {
    await navigator.clipboard.writeText(text);
    toast(`${what} copied`, 'success');
  }

  const field = (key: 'name' | 'tagline' | 'contactEmail' | 'website') => ({
    value: form[key] ?? '',
    onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value }),
    disabled: !isOwner,
  });

  return (
    <div className="mx-auto grid max-w-5xl gap-6 px-4 py-10 sm:px-6 lg:grid-cols-[1fr_320px]">
      <form onSubmit={save} className="card space-y-4 p-6">
        <div className="flex items-center gap-3">
          <OrgLogo name={form.name || org.name} palette={form.palette} />
          <div>
            <h1 className="font-display text-2xl font-bold">Public portal</h1>
            <p className="text-sm text-slate-500">What guests see at your organization’s address.</p>
          </div>
        </div>
        {!isOwner && <p className="rounded-xl bg-slate-100 px-3 py-2 text-sm text-slate-600">Only the owner can edit the portal.</p>}
        <div>
          <label className="label" htmlFor="s-name">
            Name
          </label>
          <input id="s-name" className="input" required minLength={2} maxLength={80} {...field('name')} />
        </div>
        <div>
          <label className="label" htmlFor="s-tagline">
            Tagline
          </label>
          <input id="s-tagline" className="input" maxLength={140} {...field('tagline')} />
        </div>
        <div>
          <label className="label" htmlFor="s-about">
            About
          </label>
          <textarea
            id="s-about"
            className="input min-h-28"
            maxLength={2000}
            placeholder="Who you are and what kind of events you run. The portal's assistant uses this too."
            value={form.about ?? ''}
            onChange={(e) => setForm({ ...form, about: e.target.value })}
            disabled={!isOwner}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="s-email">
              Contact email
            </label>
            <input id="s-email" type="email" className="input" maxLength={320} {...field('contactEmail')} />
          </div>
          <div>
            <label className="label" htmlFor="s-web">
              Website
            </label>
            <input id="s-web" type="url" className="input" placeholder="https://" maxLength={300} {...field('website')} />
          </div>
        </div>
        <div>
          <p className="label">Brand colours</p>
          <PalettePicker value={form.palette} onChange={(palette) => setForm({ ...form, palette })} disabled={!isOwner} />
        </div>
        {error && <ErrorNote error={error} />}
        {isOwner && (
          <Button type="submit" busy={busy}>
            Save portal
          </Button>
        )}
      </form>

      <aside className="space-y-4">
        <section className="card p-5">
          <h2 className="font-semibold">Your portal</h2>
          <p className="mt-1 text-sm break-all text-slate-600">{orgView.portalUrl}</p>
          <div className="mt-3 flex gap-2">
            <Button size="sm" variant="secondary" icon={<Copy className="size-3.5" />} onClick={() => void copy(orgView.portalUrl!, 'Portal link')}>
              Copy
            </Button>
            <a href={orgView.portalUrl!} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100">
              <ExternalLink className="size-3.5" /> Open
            </a>
          </div>
        </section>
        <section className="card p-5">
          <h2 className="flex items-center gap-2 font-semibold">
            <KeyRound className="size-4 text-cue-600" aria-hidden /> Join code
          </h2>
          <p className="mt-1 text-sm text-slate-600">Teammates enter this after signing in to manage events with you.</p>
          <div className="mt-3 flex items-center gap-2">
            <code className="rounded-lg bg-slate-100 px-3 py-1.5 font-mono text-lg tracking-widest">{org.joinCode}</code>
            <Button size="sm" variant="ghost" icon={<Copy className="size-3.5" />} onClick={() => void copy(org.joinCode, 'Join code')}>
              Copy
            </Button>
          </div>
        </section>
        <section className="card p-5">
          <h2 className="flex items-center gap-2 font-semibold">
            <Users className="size-4 text-cue-600" aria-hidden /> Members · {orgView.members.length}
          </h2>
          <ul className="mt-3 space-y-2 text-sm">
            {orgView.members.map((m) => (
              <li key={m.userId} className="flex items-center justify-between gap-2">
                <span className="truncate text-slate-700">{m.email || 'Organizer'}</span>
                <Badge tone={m.role === 'owner' ? 'amber' : 'slate'}>{m.role}</Badge>
              </li>
            ))}
          </ul>
        </section>
      </aside>
    </div>
  );
}
