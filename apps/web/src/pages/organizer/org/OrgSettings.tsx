/** Organization settings: the public portal's profile, the join code for teammates, and members. */
import type { OrganizationBody, Palette } from '@huddle/contracts';
import { ArrowUpRight, Copy, KeyRound, Users } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { OrgLogo, PalettePicker } from '../../../components/Brand';
import { Badge, Button, ErrorNote, useToast } from '../../../components/ui';
import { api } from '../../../lib/api';
import { useOrg } from './context';
import { OrgSetup } from './OrgSetup';
import { AddEventsPanel } from './PortalEvents';
import '../dashboard.css';
import './org.css';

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
    <div className="huddle-dashboard huddle-column">
      <header className="org-hero">
        <OrgLogo name={form.name || org.name} palette={form.palette} size="lg" />
        <div>
          <p className="hd-eyebrow">YOUR ORGANIZATION</p>
          <h1>{org.name}</h1>
          <p className="break-all">{orgView.portalUrl?.replace(/^https?:\/\//, '')}</p>
        </div>
        <div className="org-hero__link">
          <button type="button" onClick={() => void copy(orgView.portalUrl!, 'Portal link')}>
            <Copy aria-hidden /> Copy link
          </button>
          <a href={orgView.portalUrl!} target="_blank" rel="noreferrer">
            Open portal <ArrowUpRight aria-hidden />
          </a>
        </div>
      </header>

      <AddEventsPanel />

      <div className="org-grid">
        <form onSubmit={save} className="org-panel">
          <h2>Public portal</h2>
          <p>{isOwner ? 'What guests see at your organization’s address.' : 'Only the owner can edit the portal.'}</p>
          <div className="org-pair">
            <div>
              <label htmlFor="s-name">Name</label>
              <input id="s-name" required minLength={2} maxLength={80} {...field('name')} />
            </div>
            <div>
              <label htmlFor="s-tagline">Tagline</label>
              <input id="s-tagline" maxLength={140} {...field('tagline')} />
            </div>
          </div>
          <div>
            <label htmlFor="s-about">About</label>
            <textarea
              id="s-about"
              maxLength={2000}
              placeholder="Who you are and what kind of events you run. The portal's assistant uses this too."
              value={form.about ?? ''}
              onChange={(e) => setForm({ ...form, about: e.target.value })}
              disabled={!isOwner}
            />
          </div>
          <div className="org-pair">
            <div>
              <label htmlFor="s-email">Contact email</label>
              <input id="s-email" type="email" maxLength={320} {...field('contactEmail')} />
            </div>
            <div>
              <label htmlFor="s-web">Website</label>
              <input id="s-web" type="url" placeholder="https://" maxLength={300} {...field('website')} />
            </div>
          </div>
          <div>
            <p className="org-label">Brand colours</p>
            <PalettePicker value={form.palette} onChange={(palette) => setForm({ ...form, palette })} disabled={!isOwner} />
          </div>
          {error && <ErrorNote error={error} />}
          {isOwner && (
            <Button type="submit" className="org-main" busy={busy}>
              Save portal
            </Button>
          )}
        </form>

        <aside className="org-side">
          <section className="org-panel">
            <h2>
              <KeyRound aria-hidden /> Join code
            </h2>
            <p>Teammates enter this after signing in to manage events with you.</p>
            <div className="org-code">
              <code>{org.joinCode}</code>
              <button type="button" aria-label="Copy join code" onClick={() => void copy(org.joinCode, 'Join code')}>
                <Copy aria-hidden /> Copy
              </button>
            </div>
          </section>
          <section className="org-panel">
            <h2>
              <Users aria-hidden /> Members · {orgView.members.length}
            </h2>
            <ul className="org-members">
              {orgView.members.map((m) => (
                <li key={m.userId}>
                  <span>{m.email || 'Organizer'}</span>
                  <Badge tone={m.role === 'owner' ? 'amber' : 'slate'}>{m.role}</Badge>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
