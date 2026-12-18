import { type OrganizerEventView, touchedIds } from '@huddle/contracts';
import { AlertTriangle, Eye, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { SitePage } from '../../../components/site/SitePage';
import { Button, EmptyState, useToast } from '../../../components/ui';
import { api } from '../../../lib/api';
import { absolute, eventPath } from '../../../lib/links';

export function PreviewTab({
  view,
  onChange,
}: {
  view: OrganizerEventView;
  onChange: (v: OrganizerEventView) => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const details = view.event.draft;
  if (!details) return <EmptyState icon={<Eye className="size-6" />} title="Nothing drafted yet" />;
  const live = view.event.status === 'published';
  const reservedUrl = absolute(eventPath(view.event.slug, view.event.orgSlug));

  async function discard() {
    if (!window.confirm('Throw away the unpublished changes and go back to the live version?')) return;
    setBusy(true);
    try {
      onChange(await api.discardDraft(view.event.id));
      toast('Changes discarded');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50/95 px-5 py-3 backdrop-blur">
        {live && view.hasUnpublishedChanges ? (
          <div className="flex flex-wrap items-start gap-3">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-cue-600" />
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-semibold text-slate-900">Guests still see the previous version. Not published yet:</p>
              <ul className="mt-1 list-inside list-disc text-slate-700">
                {view.pendingChanges.map((c, i) => (
                  <li key={i}>{c.text}</li>
                ))}
              </ul>
            </div>
            <Button
              variant="secondary"
              size="sm"
              busy={busy}
              icon={<RotateCcw className="size-3.5" />}
              onClick={() => void discard()}
            >
              Discard
            </Button>
          </div>
        ) : (
          <p className="flex items-center gap-2 text-sm text-slate-600">
            <Eye className="size-4" />
            {live
              ? 'This is exactly what guests see at your link.'
              : 'Preview only — publish to make this reserved guest link live.'}
          </p>
        )}
      </div>
      {!live && (
        <div className="mx-5 mt-5 rounded-2xl border-2 border-[#ffa7c6] bg-[#fff2d9] p-4 text-[#32142f] sm:mx-8">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#fa461f]">Your reserved guest link</p>
          <p className="mt-1 break-all font-mono text-sm font-semibold">{reservedUrl}</p>
          <p className="mt-1 text-sm">This address is held for your event. Publish to share it with guests.</p>
        </div>
      )}
      <SitePage
        details={details}
        site={view.site}
        media={view.media}
        highlight={touchedIds(view.pendingChanges)}
        registerHref={details.registration.enabled ? '#register' : null}
      />
    </div>
  );
}
