/** The e-invitation: edit the card itself on one side, its look, wording and delivery on the other. */
import type { Invitation, OrganizerEventView, Palette } from '@huddle/contracts';
import { AlertTriangle, Check, Copy, Download, ExternalLink, Loader2, Lock, Sparkles, Undo2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { downloadPng } from '../../../components/invitation/download';
import { useToast } from '../../../components/ui';
import { api } from '../../../lib/api';
import { absolute, eventPath } from '../../../lib/links';
import { CardEditor } from './invitation/CardEditor';
import { EmailInvites } from './invitation/EmailInvites';
import './invitation/invitation.css';
import { PaletteCards } from './invitation/PaletteCards';
import { useInvitation } from './invitation/useInvitation';

const TONES = ['Warm', 'Playful', 'Formal', 'Short and bold'];

export function InvitationTab({
  view,
  onChange,
  onCopy,
}: {
  view: OrganizerEventView;
  onChange: (v: OrganizerEventView) => void;
  onCopy: (url: string) => void;
}) {
  const toast = useToast();
  const { event } = view;
  const details = event.published ?? event.draft!;
  const { invitation, status, change, flush } = useInvitation(event.id, details.invitation, onChange);
  const [writing, setWriting] = useState<string | null>(null);
  const [ownTone, setOwnTone] = useState('');
  const [beforeRewrite, setBeforeRewrite] = useState<Invitation | null>(null);
  const [downloading, setDownloading] = useState(false);
  const card = useRef<SVGSVGElement>(null);
  const live = event.status === 'published';
  const eventUrl = absolute(eventPath(event.slug, event.orgSlug));
  const inviteUrl = `${eventUrl}/invite`;

  function edit(next: Invitation) {
    setBeforeRewrite(null);
    change(next);
  }

  async function rewrite(tone: string) {
    setWriting(tone);
    try {
      if (!(await flush())) throw new Error('Your last change could not be saved. Try again.');
      onChange(await api.generateInvitation(event.id, tone, invitation.palette));
      setBeforeRewrite(invitation);
      setOwnTone('');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setWriting(null);
    }
  }

  async function download() {
    setDownloading(true);
    try {
      await downloadPng(card.current!, `${event.slug}-invitation.png`);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="invite-editor">
      <div className="invite-stage">
        <div className="studio-strip">
          {live ? (
            <p className="min-w-0 flex-1 truncate text-[#32142f]/75" title={inviteUrl}>
              <span className="max-sm:hidden">Invitation link: </span>
              <strong className="text-[#32142f]">{inviteUrl.replace(/^https?:\/\//, '')}</strong>
            </p>
          ) : (
            <p className="min-w-0 flex-1 truncate text-[#32142f]/75">The invitation link works once you publish the page.</p>
          )}
          <div className="invite-actions">
            {live && (
              <>
                <button type="button" onClick={() => onCopy(inviteUrl)} aria-label="Copy invitation link" title="Copy link">
                  <Copy /> <span>Copy link</span>
                </button>
                <a href={inviteUrl} target="_blank" rel="noreferrer" aria-label="Open invitation page" title="Open">
                  <ExternalLink /> <span>Open</span>
                </a>
              </>
            )}
            <button type="button" onClick={() => void download()} disabled={downloading} aria-label="Save card as image" title="Save image">
              {downloading ? <Loader2 className="animate-spin" /> : <Download />} <span>Save image</span>
            </button>
          </div>
        </div>
        <div className="invite-canvas">
          <CardEditor ref={card} details={details} invitation={invitation} url={eventUrl} onChange={edit} />
        </div>
      </div>

      <div className="invite-panel">
        <header>
          <h2>E-invitation</h2>
          <SaveNote status={status} onRetry={() => void flush()} />
        </header>
        <p className="invite-hint">Click the headline or message on the card to change it.</p>

        <section>
          <h3>Look</h3>
          <PaletteCards value={invitation.palette} onChange={(palette: Palette) => edit({ ...invitation, palette })} />
        </section>

        <section>
          <h3>
            <Sparkles aria-hidden /> Rewrite with AI
          </h3>
          <div className="invite-tones">
            {TONES.map((tone) => (
              <button key={tone} type="button" disabled={!!writing} onClick={() => void rewrite(tone)}>
                {writing === tone && <Loader2 className="animate-spin" />}
                {tone}
              </button>
            ))}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (ownTone.trim()) void rewrite(ownTone.trim());
              }}
            >
              <input
                aria-label="Your own tone"
                placeholder="Your own tone, then Enter"
                maxLength={200}
                disabled={!!writing}
                value={ownTone}
                onChange={(e) => setOwnTone(e.target.value)}
              />
            </form>
          </div>
          {beforeRewrite && !writing && (
            <button type="button" className="invite-undo" onClick={() => edit(beforeRewrite)}>
              <Undo2 aria-hidden /> Put my wording back
            </button>
          )}
        </section>

        <section>
          <h3>Send by email</h3>
          {live ? (
            <EmailInvites eventId={event.id} beforeSend={flush} />
          ) : (
            <p className="invite-locked">
              <Lock aria-hidden /> Publish the page first, so the link in the email works.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}

function SaveNote({ status, onRetry }: { status: 'saved' | 'saving' | 'error'; onRetry: () => void }) {
  if (status === 'error')
    return (
      <button type="button" className="invite-status is-error" onClick={onRetry}>
        <AlertTriangle aria-hidden /> Not saved. Try again
      </button>
    );
  return (
    <span className="invite-status" role="status">
      {status === 'saving' ? (
        <>
          <Loader2 className="animate-spin" aria-hidden /> Saving
        </>
      ) : (
        <>
          <Check aria-hidden /> Saved
        </>
      )}
    </span>
  );
}
