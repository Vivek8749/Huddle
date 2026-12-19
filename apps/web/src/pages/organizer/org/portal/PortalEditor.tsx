/** Edit the public portal beside a live preview of it. */
import type { OrganizationBody, Palette, PublicOrgView } from '@huddle/contracts';
import { ArrowUpRight, Copy } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { PalettePicker } from '../../../../components/Brand';
import { Button, ErrorNote, useToast } from '../../../../components/ui';
import { api } from '../../../../lib/api';
import { useLoad } from '../../../../lib/hooks';
import { useCopy, withoutScheme } from '../../../../lib/share';
import { PortalView } from '../../../guest/OrgPortalPage';
import { PreviewFrame, PreviewModes, usePreviewMode } from '../../studio/PreviewFrame';
import { useOrg } from '../context';
import { AddEventsPanel } from '../PortalEvents';
import '../../dashboard.css';
import '../org.css';
import './portal.css';

export function PortalEditor() {
  const { orgView, setOrgView } = useOrg();
  const org = orgView.organization!;
  const isOwner = orgView.role === 'owner';
  const toast = useToast();
  const copy = useCopy();
  const [mode, setMode] = usePreviewMode();
  const { data: portal, reload } = useLoad(() => api.publicOrg(org.slug), [org.slug]);
  const saved: Required<OrganizationBody> & { palette: Palette } = {
    name: org.name,
    tagline: org.tagline,
    about: org.about,
    contactEmail: org.contactEmail,
    website: org.website,
    palette: org.palette,
  };
  const [form, setForm] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  const preview: PublicOrgView = { organization: { ...form, name: form.name || org.name, slug: org.slug }, events: portal?.events ?? [] };

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const next = await api.updateOrg(form);
      setOrgView(next);
      const { name, tagline, about, contactEmail, website, palette } = next.organization!;
      setForm({ name, tagline, about, contactEmail, website, palette });
      toast('Portal updated', 'success');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const field = (key: 'name' | 'tagline' | 'about' | 'contactEmail' | 'website') => ({
    value: form[key],
    onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value }),
    disabled: !isOwner,
  });

  return (
    <div className="huddle-dashboard huddle-column">
      <header className="org-top">
        <p className="hd-eyebrow">{org.name.toUpperCase()}</p>
        <h1>Public portal</h1>
        <p>One address for everything you run. Live events appear here by themselves.</p>
        <div className="pe-address">
          <a href={orgView.portalUrl!} target="_blank" rel="noreferrer">
            {withoutScheme(orgView.portalUrl!)} <ArrowUpRight aria-hidden />
          </a>
          <button type="button" onClick={() => void copy(orgView.portalUrl!, 'Portal link')}>
            <Copy aria-hidden /> Copy link
          </button>
        </div>
      </header>

      <AddEventsPanel onAdded={() => void reload(true)} />

      <div className="pe-grid">
        <form onSubmit={save} className="org-panel">
          {!isOwner && <p className="pe-note">Only owners can edit the portal.</p>}
          <div>
            <p className="org-label">Brand colours</p>
            <PalettePicker value={form.palette} onChange={(palette) => setForm({ ...form, palette })} disabled={!isOwner} />
          </div>
          <div>
            <label htmlFor="s-name">Name</label>
            <input id="s-name" required minLength={2} maxLength={80} {...field('name')} />
          </div>
          <div>
            <label htmlFor="s-tagline">Tagline</label>
            <input id="s-tagline" maxLength={140} placeholder="One line under your name" {...field('tagline')} />
          </div>
          <div>
            <label htmlFor="s-about">About</label>
            <textarea id="s-about" maxLength={2000} placeholder="Who you are and what you run. The portal’s assistant answers from this too." {...field('about')} />
          </div>
          <div>
            <label htmlFor="s-email">Contact email</label>
            <input id="s-email" type="email" maxLength={320} {...field('contactEmail')} />
          </div>
          <div>
            <label htmlFor="s-web">Website</label>
            <input id="s-web" type="url" placeholder="https://" maxLength={300} {...field('website')} />
          </div>
          {error && <ErrorNote error={error} />}
          {isOwner && (
            <div className="pe-save">
              <Button type="submit" className="org-main" busy={busy} disabled={!dirty}>
                Save portal
              </Button>
              {dirty && (
                <button type="button" onClick={() => setForm(saved)}>
                  Undo changes
                </button>
              )}
            </div>
          )}
        </form>

        <section className="pe-preview" aria-label="Portal preview">
          <div>
            <p>{dirty ? 'Preview · not saved yet' : 'Preview'}</p>
            <PreviewModes mode={mode} onChange={setMode} />
          </div>
          <div className="preview-canvas">
            <PreviewFrame mode={mode} title={`${org.name} portal preview`}>
              {/* Links in the preview would leave this page. */}
              <div onClickCapture={(e) => (e.target as Element).closest('a') && e.preventDefault()}>
                <PortalView view={preview} />
              </div>
            </PreviewFrame>
          </div>
        </section>
      </div>
    </div>
  );
}
