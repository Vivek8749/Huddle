import type { AssistResponse, ChatMessage, OrganizerEventView } from '@huddle/contracts';
import {
  ArrowLeft,
  PanelLeftClose,
  Pin,
  Sparkles,
  ExternalLink,
  FileText,
  Image,
  Mail,
  Users,
  UserRound,
  History,
  MessageCircleQuestion,
  ListChecks,
  Eye,
  Rocket,
  Share2,
  Trash2,
} from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Badge, Button, cx, ErrorNote, Spinner, useToast } from '../../../components/ui';
import { api } from '../../../lib/api';
import { useLoad } from '../../../lib/hooks';
import { QuestionInbox, useQuestions } from '../../../components/QuestionInbox';
import { DraftHistory } from './DraftHistory';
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
import { useOrg } from '../org/context';

type Tab = 'page' | 'content' | 'design' | 'invitation' | 'guests' | 'crew' | 'updates' | 'questions' | 'history';

const NAV_KEY = 'huddle.studio.nav';

/** The menu rests as icons and opens on hover, unless the organizer chose to keep it open. */
const readNavCollapsed = () => localStorage.getItem(NAV_KEY) !== 'expanded';

export function Studio() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { designDirty, setDesignDirty } = useOrg();
  const [tab, setTabState] = useState<Tab>(() => {
    const requested = new URLSearchParams(window.location.search).get('tab');
    return ['page', 'content', 'design', 'invitation', 'guests', 'crew', 'updates', 'questions', 'history'].includes(requested ?? '')
      ? (requested as Tab)
      : 'page';
  });
  const [publishing, setPublishing] = useState(false);
  const [sharing, setSharing] = useState(new URLSearchParams(window.location.search).get('share') === '1');
  const [chatOpen, setChatOpen] = useState(false);
  const [navCollapsed, setNavCollapsed] = useState(readNavCollapsed);
  const view = useLoad(() => api.getEvent(id), [id]);
  const inbox = useQuestions(id);
  const chat = useLoad(() => api.messages(id), [id]);

  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (designDirty) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [designDirty]);
  useEffect(() => () => setDesignDirty(false), [setDesignDirty]);

  // On phones the menu is a swipeable row, so bring the open section into view however it was opened.
  const nav = useRef<HTMLElement>(null);
  const loaded = !!view.data && !chat.loading;
  useEffect(() => {
    nav.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [tab, loaded]);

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
  const setTab = (next: Tab) => {
    if (
      tab === 'design' &&
      designDirty &&
      next !== 'design' &&
      !window.confirm('You have unsaved design changes. Leave without saving?')
    )
      return;
    if (tab === 'design' && next !== 'design') setDesignDirty(false);
    setTabState(next);
  };

  const toggleNav = () => {
    localStorage.setItem(NAV_KEY, navCollapsed ? 'expanded' : 'collapsed');
    setNavCollapsed(!navCollapsed);
  };
  const showChat = chatOpen && tab !== 'design';
  // These fit the window and scroll inside themselves.
  const fillsWindow = tab === 'page' || tab === 'design' || tab === 'invitation';

  const setView = (next: OrganizerEventView) => view.setData(next);
  const onAssist = (res: AssistResponse) => {
    chat.setData((prev: ChatMessage[] | null) => [...(prev ?? []), res.userMessage, res.assistantMessage]);
    setView(res.view);
    if (res.view.hasUnpublishedChanges) setTab('page');
  };

  const eventUrl = v.guestUrl;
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

  const groups: Array<{ title: string; items: Array<{ key: Tab; label: string; icon: ReactNode; count?: number }> }> = [
    {
      title: 'Event page',
      items: [
        {
          key: 'page',
          label: 'Preview',
          icon: <Eye />,
          count: v.hasUnpublishedChanges && isLive ? v.pendingChanges.length : undefined,
        },
        { key: 'content', label: 'Details', icon: <FileText /> },
        { key: 'history', label: 'Change history', icon: <ListChecks /> },
        { key: 'design', label: 'Design & photos', icon: <Image /> },
      ],
    },
    {
      title: 'People',
      items: [
        { key: 'invitation', label: 'E-invitation', icon: <Mail /> },
        { key: 'guests', label: 'Guests', icon: <Users />, count: v.counts.guests || undefined },
        { key: 'questions', label: 'Questions', icon: <MessageCircleQuestion />, count: inbox.pending || undefined },
        { key: 'crew', label: 'Crew', icon: <UserRound />, count: v.counts.staff || undefined },
        { key: 'updates', label: 'Updates & acks', icon: <History /> },
      ],
    },
  ];

  return (
    <div className="studio-event-rail flex h-full min-h-0 w-full min-w-0 flex-col">
      {/* top bar */}
      <div className="studio-toolbar flex flex-wrap items-center gap-2 border-b border-[#32142f]/10 bg-[#fff2d9] py-1.5 text-[#32142f]">
        <Link
          to="/app"
          onClick={(event) => {
            if (designDirty && !window.confirm('You have unsaved design changes. Leave without saving?'))
              event.preventDefault();
            else setDesignDirty(false);
          }}
          className="-ml-1.5 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
          aria-label="Back to events"
        >
          <ArrowLeft className="size-5" />
        </Link>
        <div className="studio-event-title">
          <h1 className="truncate text-lg text-[#32142f]">{details?.title ?? 'Untitled event'}</h1>
          <div className="flex flex-none items-center gap-1.5">
            <Badge tone={isLive ? 'green' : 'slate'}>{isLive ? `Live · v${record.version}` : 'Draft'}</Badge>
            {isLive && v.hasUnpublishedChanges && <Badge tone="amber">Unpublished changes</Badge>}
          </div>
        </div>
        {isLive && (
          <div className="studio-live-actions flex items-center gap-1">
            <Button
              className="studio-share-button"
              variant="ghost"
              size="sm"
              icon={<Share2 className="size-4" />}
              onClick={() => setSharing(true)}
            >
              Share event
            </Button>
            <a
              href={eventUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
            >
              <ExternalLink className="size-4" /> <span className="studio-open-label">Open</span>
            </a>
          </div>
        )}
        {tab !== 'design' && (
          <button
            className="studio-assistant-toggle"
            onClick={() => setChatOpen((open) => !open)}
            aria-expanded={chatOpen}
          >
            <Sparkles className="size-4" />
            <span className="studio-assistant-label">Assistant</span>
          </button>
        )}
        <Button
          variant="ghost"
          size="sm"
          onClick={() => void remove()}
          aria-label="Delete event"
          icon={<Trash2 className="size-4" />}
        />
        {canPublish && (
          <Button
            className="studio-publish-button"
            variant="primary"
            size="sm"
            icon={<Rocket className="size-4" />}
            onClick={() => {
              if (designDirty && !window.confirm('You have unsaved design changes. Publish the saved version instead?'))
                return;
              setPublishing(true);
            }}
          >
            {isLive ? 'Review & publish update' : 'Publish page'}
          </Button>
        )}
      </div>
      <div className="studio-workspace relative flex min-h-0 flex-1 flex-col lg:flex-row">
        <nav ref={nav} className={cx('studio-nav', navCollapsed && 'is-collapsed')} aria-label="Event sections">
          {groups.map((group) => (
            <div key={group.title} className="studio-nav-group">
              <p className="studio-nav-title">{group.title}</p>
              {group.items.map(({ key, label, icon, count }) => (
                <button
                  key={key}
                  type="button"
                  className="studio-nav-item"
                  aria-label={count === undefined ? label : `${label}, ${count}${key === 'page' ? ' unpublished changes' : ''}`}
                  aria-current={tab === key ? 'page' : undefined}
                  onClick={() => setTab(key)}
                >
                  {icon}
                  <span>{label}</span>
                  {count !== undefined && (
                    <span className={cx('studio-nav-count', key === 'page' && 'is-pending')}>
                      {count}
                    </span>
                  )}
                </button>
              ))}
            </div>
          ))}
          <button
            type="button"
            className="studio-nav-item studio-nav-toggle"
            aria-label={navCollapsed ? 'Keep menu open' : 'Collapse menu'}
            onClick={toggleNav}
          >
            {navCollapsed ? <Pin /> : <PanelLeftClose />}
            <span>{navCollapsed ? 'Keep menu open' : 'Collapse menu'}</span>
          </button>
        </nav>
        <section
          key={`${id}:${tab}`}
          className={cx('studio-content min-h-0 min-w-0 flex-1', fillsWindow ? 'overflow-hidden' : 'overflow-y-auto')}
        >
          {tab === 'page' && <PreviewTab view={v} onChange={setView} />}
          {tab === 'content' && details && <ContentTab view={v} onChange={setView} />}
          {tab === 'design' && details && <DesignTab view={v} onChange={setView} onDirtyChange={setDesignDirty} />}
          {tab === 'invitation' && <InvitationTab view={v} onChange={setView} onCopy={(url) => void copyLink(url)} />}
          {tab === 'guests' && <GuestsTab eventId={id} />}
          {tab === 'questions' && <div className="studio-page"><QuestionInbox inbox={inbox} eventId={id} /></div>}
          {tab === 'history' && <DraftHistory eventId={id} updatedAt={record.updatedAt} />}
          {tab === 'crew' && <CrewTab eventId={id} details={details} onChanged={() => void view.reload(true)} />}
          {tab === 'updates' && <UpdatesTab eventId={id} />}
        </section>
        {showChat && (
          <aside className="assistant-dock" aria-label="Assistant">
            <ChatPanel
              eventId={id}
              messages={chat.data ?? []}
              isPublished={isLive}
              onResponse={onAssist}
              onClose={() => setChatOpen(false)}
            />
          </aside>
        )}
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
