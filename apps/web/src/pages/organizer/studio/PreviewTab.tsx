import { type OrganizerEventView, touchedIds } from '@huddle/contracts';
import { AlertTriangle, Eye, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { PreviewFrame, PreviewModes, usePreviewMode } from './PreviewFrame';
import { StudioSitePreview } from './StudioSitePreview';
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
  const [mode, setMode] = usePreviewMode();
  const details = view.event.draft;
  if (!details) return <EmptyState icon={<Eye className="size-6" />} title="Nothing drafted yet" />;
  const live = view.event.status === 'published';
  const url = absolute(eventPath(view.event.slug, view.event.orgSlug));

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

  const changed = live && view.hasUnpublishedChanges;
  const changes = view.pendingChanges.map((c) => c.text).join(' · ');

  return (
    <div className="studio-preview">
      <div className="studio-strip">
        {changed ? (
          <>
            <AlertTriangle className="size-4 shrink-0 text-[#fa461f]" aria-hidden />
            <p className="min-w-0 flex-1 truncate text-[#32142f]/75" title={changes}>
              <strong className="text-[#32142f]">Not published yet:</strong> {changes}
            </p>
            <Button
              variant="ghost"
              size="sm"
              busy={busy}
              icon={<RotateCcw className="size-3.5" />}
              onClick={() => void discard()}
            >
              Discard
            </Button>
          </>
        ) : (
          <p className="min-w-0 flex-1 truncate text-[#32142f]/75" title={url}>
            <span className="max-sm:hidden">{live ? 'Guest link: ' : 'Link once published: '}</span>
            <strong className="text-[#32142f]">{url.replace(/^https?:\/\//, '')}</strong>
          </p>
        )}
        <PreviewModes mode={mode} onChange={setMode} />
      </div>
      <div className="preview-canvas">
        <PreviewFrame mode={mode} title={`${details.title || 'Event'} preview`}>
          <StudioSitePreview
            view={view}
            details={details}
            site={view.site}
            media={view.media}
            highlight={touchedIds(view.pendingChanges)}
          />
        </PreviewFrame>
      </div>
    </div>
  );
}
