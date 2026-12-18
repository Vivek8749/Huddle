import type { Invitation, OrganizerEventView } from '@huddle/contracts';
import { Download, ExternalLink, Send, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { PalettePicker } from '../../../components/Brand';
import { downloadPng, InvitationCard } from '../../../components/InvitationCard';
import { Button, useToast } from '../../../components/ui';
import { api } from '../../../lib/api';
import { absolute, eventPath } from '../../../lib/links';

export function InvitationTab({
  view,
  onChange,
}: {
  view: OrganizerEventView;
  onChange: (v: OrganizerEventView) => void;
}) {
  const toast = useToast();
  const details = view.event.published ?? view.event.draft!;
  const [form, setForm] = useState<Invitation>(details.invitation);
  const [tone, setTone] = useState('');
  const [busy, setBusy] = useState<'ai' | 'save' | 'send' | 'png' | null>(null);
  const [emails, setEmails] = useState('');
  const svgRef = useRef<SVGSVGElement>(null);
  const live = view.event.status === 'published';
  const eventUrl = absolute(eventPath(view.event.slug, view.event.orgSlug));
  const inviteUrl = `${eventUrl}/invite`;

  useEffect(() => setForm(details.invitation), [details.invitation]);
  const dirty = JSON.stringify(form) !== JSON.stringify(details.invitation);

  async function run<T>(kind: NonNullable<typeof busy>, fn: () => Promise<T>, done?: (result: T) => void) {
    setBusy(kind);
    try {
      const result = await fn();
      done?.(result);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  }

  const emailList = emails
    .split(/[\s,;]+/)
    .map((e) => e.trim())
    .filter(Boolean);

  return (
    <div className="grid gap-8 p-5 xl:grid-cols-[minmax(0,460px)_1fr] sm:p-8">
      <div>
        <InvitationCard
          ref={svgRef}
          details={{ ...details, invitation: form }}
          url={eventUrl}
          className="w-full rounded-2xl shadow-xl"
        />
        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            busy={busy === 'png'}
            icon={<Download className="size-4" />}
            onClick={() => void run('png', () => downloadPng(svgRef.current!, `${view.event.slug}-invitation.png`))}
          >
            Download PNG
          </Button>
          {live ? (
            <a
              className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
              href={inviteUrl}
              target="_blank"
              rel="noreferrer"
            >
              <ExternalLink className="size-4" /> Shareable invitation page
            </a>
          ) : (
            <p className="text-xs text-slate-500">
              This invitation link is reserved but not live until you publish the event.
            </p>
          )}
        </div>
      </div>

      <div className="space-y-8">
        <section className="card space-y-4 p-5">
          <h2 className="font-semibold">Card text</h2>
          <div>
            <label className="label" htmlFor="inv-headline">
              Headline
            </label>
            <input
              id="inv-headline"
              className="input"
              maxLength={120}
              value={form.headline}
              onChange={(e) => setForm({ ...form, headline: e.target.value })}
            />
          </div>
          <div>
            <label className="label" htmlFor="inv-message">
              Message
            </label>
            <textarea
              id="inv-message"
              className="input min-h-20"
              maxLength={600}
              value={form.message}
              onChange={(e) => setForm({ ...form, message: e.target.value })}
            />
          </div>
          <div>
            <p className="label">Palette</p>
            <PalettePicker value={form.palette} onChange={(palette) => setForm({ ...form, palette })} />
          </div>
          <div className="flex flex-wrap items-end gap-2 border-t border-slate-100 pt-4">
            <div className="min-w-48 flex-1">
              <label className="label" htmlFor="inv-tone">
                Rewrite with AI · tone (optional)
              </label>
              <input
                id="inv-tone"
                className="input"
                placeholder="e.g. playful, formal, cozy"
                value={tone}
                onChange={(e) => setTone(e.target.value)}
              />
            </div>
            <Button
              variant="secondary"
              busy={busy === 'ai'}
              icon={<Sparkles className="size-4" />}
              onClick={() => void run('ai', () => api.generateInvitation(view.event.id, tone || undefined), onChange)}
            >
              Rewrite
            </Button>
            <Button
              disabled={!dirty}
              busy={busy === 'save'}
              onClick={() =>
                void run(
                  'save',
                  () => api.saveInvitation(view.event.id, form),
                  (v) => {
                    onChange(v);
                    toast('Invitation saved', 'success');
                  },
                )
              }
            >
              Save card
            </Button>
          </div>
          <p className="text-xs text-slate-500">
            The card isn’t part of the event details, so editing it never sends an update to guests.
          </p>
        </section>

        <section className="card space-y-3 p-5">
          <h2 className="font-semibold">Send by email</h2>
          {!live ? (
            <p className="text-sm text-slate-500">Publish the page first, then send invitations from here.</p>
          ) : (
            <>
              <label className="label" htmlFor="inv-emails">
                Email addresses (comma or new line separated, up to 50)
              </label>
              <textarea
                id="inv-emails"
                className="input min-h-20"
                placeholder="friend@example.com, team@example.com"
                value={emails}
                onChange={(e) => setEmails(e.target.value)}
              />
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-slate-500">
                  {emailList.length} address{emailList.length === 1 ? '' : 'es'} · sent with Amazon SES
                </p>
                <Button
                  variant="cue"
                  icon={<Send className="size-4" />}
                  disabled={!emailList.length || emailList.length > 50 || dirty}
                  busy={busy === 'send'}
                  onClick={() =>
                    void run(
                      'send',
                      () => api.sendInvitations(view.event.id, emailList),
                      (r) => {
                        toast(`Sending ${r.queued} invitation${r.queued === 1 ? '' : 's'}`, 'success');
                        setEmails('');
                      },
                    )
                  }
                >
                  Send invitations
                </Button>
              </div>
              {dirty && <p className="text-xs text-cue-700">Save the card first so guests get this version.</p>}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
