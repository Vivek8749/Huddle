import type { AssistResponse, ChatMessage, OrganizerEventView } from '@huddle/contracts';
import { ArrowLeft, Copy, ExternalLink, Rocket, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Badge, Button, cx, ErrorNote, Spinner, useToast } from '../../../components/ui';
import { api } from '../../../lib/api';
import { useLoad } from '../../../lib/hooks';
import { ChatPanel } from './ChatPanel';
import { ContentTab } from './ContentTab';
import { CrewTab } from './CrewTab';
import { DesignTab } from './DesignTab';
import { GuestsTab } from './GuestsTab';
import { InvitationTab } from './InvitationTab';
import { PreviewTab } from './PreviewTab';
import { PublishDialog } from './PublishDialog';
import { UpdatesTab } from './UpdatesTab';

type Tab = 'page' | 'content' | 'design' | 'invitation' | 'guests' | 'crew' | 'updates';

export function Studio() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('page');
  const [publishing, setPublishing] = useState(false);
  const view = useLoad(() => api.getEvent(id), [id]);
  const chat = useLoad(() => api.messages(id), [id]);

  if (view.loading || chat.loading) return <Spinner />;
  if (view.error || !view.data) return <div className="mx-auto max-w-xl p-8"><ErrorNote error={view.error ?? 'Not found'} onRetry={() => void view.reload()} /></div>;

  const v = view.data;
  const record = v.event;
  const details = record.draft ?? record.published;
  const isLive = record.status === 'published';
  const canPublish = !!record.draft && (!isLive || v.hasUnpublishedChanges);

  const setView = (next: OrganizerEventView) => view.setData(next);
  const onAssist = (res: AssistResponse) => {
    chat.setData((prev: ChatMessage[] | null) => [...(prev ?? []), res.userMessage, res.assistantMessage]);
    setView(res.view);
    if (res.view.hasUnpublishedChanges) setTab('page');
  };

  async function copyLink() {
    await navigator.clipboard.writeText(v.guestUrl);
    toast('Guest link copied', 'success');
  }

  async function remove() {
    if (!window.confirm(`Delete “${details?.title}”? Guests will lose the page and this can’t be undone.`)) return;
    await api.deleteEvent(id);
    navigate('/app');
  }

  const tabs: Array<[Tab, string]> = [
    ['page', v.hasUnpublishedChanges && isLive ? `Preview · ${v.pendingChanges.length} change${v.pendingChanges.length === 1 ? '' : 's'}` : 'Preview'],
    ['content', 'Details'],
    ['design', 'Design & photos'],
    ['invitation', 'E-invitation'],
    ['guests', `Guests · ${v.counts.guests}`],
    ['crew', `Crew · ${v.counts.staff}`],
    ['updates', 'Updates & acks'],
  ];

  return (
    <div className="flex h-[calc(100vh-3.5rem)] flex-col">
      {/* top bar */}
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <Link to="/app" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Back to events">
          <ArrowLeft className="size-5" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg font-semibold">{details?.title ?? 'Untitled event'}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={isLive ? 'green' : 'slate'}>{isLive ? `Live · version ${record.version}` : 'Draft · not visible to guests'}</Badge>
            {isLive && v.hasUnpublishedChanges && <Badge tone="amber">Unpublished changes</Badge>}
          </div>
        </div>
        {isLive && (
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="sm" icon={<Copy className="size-4" />} onClick={() => void copyLink()}>
              Copy guest link
            </Button>
            <a href={v.guestUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100">
              <ExternalLink className="size-4" /> Open
            </a>
          </div>
        )}
        <Button variant="ghost" size="sm" onClick={() => void remove()} aria-label="Delete event" icon={<Trash2 className="size-4" />} />
        <Button variant="cue" icon={<Rocket className="size-4" />} disabled={!canPublish} onClick={() => setPublishing(true)}>
          {isLive ? 'Review & publish update' : 'Publish page'}
        </Button>
      </div>

      <div className="grid min-h-0 flex-1 lg:grid-cols-[400px_1fr]">
        <section className="min-h-0 border-r border-slate-200 bg-white max-lg:h-[45vh]">
          <ChatPanel eventId={id} messages={chat.data ?? []} isPublished={isLive} onResponse={onAssist} />
        </section>

        <section className="flex min-h-0 min-w-0 flex-col">
          <nav className="flex gap-1 overflow-x-auto border-b border-slate-200 bg-white px-4" aria-label="Event sections">
            {tabs.map(([key, label]) => (
              <button
                key={key}
                onClick={() => setTab(key)}
                className={cx(
                  '-mb-px border-b-2 px-3 py-3 text-sm font-semibold whitespace-nowrap',
                  tab === key ? 'border-cue-500 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800',
                )}
                aria-current={tab === key ? 'page' : undefined}
              >
                {label}
              </button>
            ))}
          </nav>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {tab === 'page' && <PreviewTab view={v} onChange={setView} />}
            {tab === 'content' && details && <ContentTab view={v} onChange={setView} />}
            {tab === 'design' && details && <DesignTab view={v} onChange={setView} />}
            {tab === 'invitation' && <InvitationTab view={v} onChange={setView} />}
            {tab === 'guests' && <GuestsTab eventId={id} />}
            {tab === 'crew' && <CrewTab eventId={id} details={details} onChanged={() => void view.reload(true)} />}
            {tab === 'updates' && <UpdatesTab eventId={id} />}
          </div>
        </section>
      </div>

      {publishing && (
        <PublishDialog
          view={v}
          onClose={() => setPublishing(false)}
          onPublished={(next, notified) => {
            setView(next);
            setPublishing(false);
            toast(next.event.version === 1 ? 'Your page is live!' : notified ? 'Update published. Notices are on their way.' : 'Update published.', 'success');
            if (next.event.version > 1 && notified) setTab('updates');
          }}
        />
      )}
    </div>
  );
}
