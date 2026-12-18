import type { AssistResponse, ChatMessage, OrganizerEventView } from '@huddle/contracts';
import { ArrowLeft, ExternalLink, Rocket, Share2, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Badge, Button, cx, ErrorNote, Spinner, useToast } from '../../../components/ui';
import { api } from '../../../lib/api';
import { absolute, eventPath } from '../../../lib/links';
import { useLoad } from '../../../lib/hooks';
import { ChatPanel } from './ChatPanel';
import { ContentTab } from './ContentTab';
import { CrewTab } from './CrewTab';
import { DesignTab } from './DesignTab';
import { GuestsTab } from './GuestsTab';
import { InvitationTab } from './InvitationTab';
import { PreviewTab } from './PreviewTab';
import { PublishDialog } from './PublishDialog';
import { ShareDialog } from './ShareDialog';
import { UpdatesTab } from './UpdatesTab';

type Tab = 'page' | 'content' | 'design' | 'invitation' | 'guests' | 'crew' | 'updates';

export function Studio() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('page');
  const [publishing, setPublishing] = useState(false);
  const [sharing, setSharing] = useState(new URLSearchParams(window.location.search).get('share') === '1');
  const [chatOpen, setChatOpen] = useState(false);
  const view = useLoad(() => api.getEvent(id), [id]);
  const chat = useLoad(() => api.messages(id), [id]);

  if (view.loading || chat.loading) return <Spinner />;
  if (view.error || !view.data)
    return (
      <div className="mx-auto max-w-xl p-8">
        <ErrorNote error={view.error ?? 'Not found'} onRetry={() => void view.reload()} />
      </div>
    );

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

  const eventUrl = absolute(eventPath(record.slug, record.orgSlug));
  async function copyLink(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      toast('Link copied', 'success');
    } catch {
      window.prompt('Copy this link', url);
    }
  }

  async function remove() {
    if (!window.confirm(`Delete “${details?.title}”? Guests will lose the page and this can’t be undone.`)) return;
    await api.deleteEvent(id);
    navigate('/app');
  }

  const tabs: Array<[Tab, string]> = [
    [
      'page',
      v.hasUnpublishedChanges && isLive
        ? `Preview · ${v.pendingChanges.length} change${v.pendingChanges.length === 1 ? '' : 's'}`
        : 'Preview',
    ],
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
      <div className="flex flex-wrap items-center gap-3 border-b border-[#ffa7c6]/50 bg-[#fff2d9] px-4 py-3 text-[#32142f] sm:px-6">
        <Link to="/app" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Back to events">
          <ArrowLeft className="size-5" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg font-semibold text-[#32142f]">{details?.title ?? 'Untitled event'}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={isLive ? 'green' : 'slate'}>
              {isLive ? `Live · version ${record.version}` : 'Draft · not visible to guests'}
            </Badge>
            {isLive && v.hasUnpublishedChanges && <Badge tone="amber">Unpublished changes</Badge>}
          </div>
        </div>
        {isLive && (
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="sm" icon={<Share2 className="size-4" />} onClick={() => setSharing(true)}>
              Share event
            </Button>
            <a
              href={eventUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
            >
              <ExternalLink className="size-4" /> Open
            </a>
          </div>
        )}
        <Button
          variant="ghost"
          size="sm"
          onClick={() => void remove()}
          aria-label="Delete event"
          icon={<Trash2 className="size-4" />}
        />
        <Button
          variant="cue"
          icon={<Rocket className="size-4" />}
          disabled={!canPublish}
          onClick={() => setPublishing(true)}
        >
          {isLive ? 'Review & publish update' : 'Publish page'}
        </Button>
      </div>
      <button
        className="border-b border-[#ffa7c6]/40 bg-[#fff2d9] px-4 py-2 text-left text-sm font-semibold text-[#32142f] lg:hidden"
        onClick={() => setChatOpen((open) => !open)}
        aria-expanded={chatOpen}
      >
        {chatOpen ? 'Hide assistant' : 'Show assistant'}
      </button>

      <div className="grid min-h-0 flex-1 lg:grid-cols-[400px_1fr]">
        <section
          className={`${chatOpen ? 'flex' : 'hidden'} min-h-0 border-r border-slate-200 bg-white max-lg:h-[38vh] lg:flex`}
        >
          <ChatPanel eventId={id} messages={chat.data ?? []} isPublished={isLive} onResponse={onAssist} />
        </section>

        <section className="flex min-h-0 min-w-0 flex-col">
          <nav
            className="flex gap-1 overflow-x-auto border-b border-[#ffa7c6]/40 bg-[#fffaf2] px-4"
            aria-label="Event sections"
          >
            {tabs.map(([key, label]) => (
              <button
                key={key}
                onClick={() => setTab(key)}
                className={cx(
                  '-mb-px border-b-2 px-3 py-3 text-sm font-semibold whitespace-nowrap',
                  tab === key
                    ? 'border-[#fa461f] text-[#32142f]'
                    : 'border-transparent text-slate-500 hover:text-[#32142f]',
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
            toast(
              next.event.version === 1
                ? 'Your page is live!'
                : notified
                  ? 'Update published. Notices are on their way.'
                  : 'Update published.',
              'success',
            );
            if (next.event.version > 1 && notified) setTab('updates');
            else if (next.event.version === 1) setSharing(true);
          }}
        />
      )}
      {sharing && isLive && (
        <ShareDialog
          eventUrl={eventUrl}
          onCopy={(url) => void copyLink(url)}
          onClose={() => setSharing(false)}
          onEmail={() => {
            setSharing(false);
            setTab('invitation');
          }}
        />
      )}
    </div>
  );
}
