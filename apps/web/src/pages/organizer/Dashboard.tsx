import { formatDateTime } from '@huddle/contracts';
import { CalendarPlus, ChevronRight, Copy, ExternalLink, Send, Sparkles } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { OrgLogo } from '../../components/Brand';
import { Badge, Button, EmptyState, ErrorNote, Spinner, useToast } from '../../components/ui';
import { api } from '../../lib/api';
import { timeAgo, useLoad } from '../../lib/hooks';
import { useOrg } from './org/context';

const EXAMPLES = [
  'Our campus winter festival, Frostlight 2026, is on 23 December from 4 to 10 PM on the Central Lawn. Opening ceremony at 4, food stalls all evening, Harmonix acapella at 7 on the open-air stage, and a lantern walk at 9:15. Student Center Hall B is the indoor backup: use the East entrance, it has a ramp and a lift. Up to 400 guests.',
  'A 1-day developer meetup on 10 January, 10 AM to 5 PM at the Innovation Centre auditorium: keynote, two talk tracks, lunch, and lightning talks. 150 seats.',
];

export function Dashboard() {
  const navigate = useNavigate();
  const { orgView } = useOrg();
  const org = orgView.organization;
  const toast = useToast();
  const { data: events, error, loading, reload } = useLoad(() => api.listEvents(), []);
  const [text, setText] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  async function create(e: FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setCreating(true);
    setCreateError(null);
    try {
      const res = await api.createEvent(text.trim());
      navigate(`/app/events/${res.view.event.id}`);
    } catch (err) {
      setCreateError((err as Error).message);
      setCreating(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <section className="card mb-6 flex flex-wrap items-center gap-4 p-4 sm:px-6">
        <OrgLogo name={org.name} palette={org.palette} />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{org.name}</p>
          <p className="truncate text-sm text-slate-500">
            Public portal: <span className="font-medium text-slate-700">{orgView.portalUrl}</span>
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="secondary"
            icon={<Copy className="size-3.5" />}
            onClick={() => void navigator.clipboard.writeText(orgView.portalUrl!).then(() => toast('Portal link copied', 'success'))}
          >
            Copy link
          </Button>
          <a href={orgView.portalUrl!} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100">
            <ExternalLink className="size-3.5" /> Open
          </a>
          <Link to="/app/organization" className="inline-flex items-center rounded-xl px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100">
            Settings
          </Link>
        </div>
      </section>
      <section className="card overflow-hidden">
        <div className="bg-gradient-to-br from-slate-900 to-slate-800 px-6 py-6 text-white sm:px-8">
          <p className="flex items-center gap-2 text-sm font-semibold text-cue-400">
            <Sparkles className="size-4" /> New event
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold">What are you organizing?</h1>
          <p className="mt-1 text-sm text-slate-300">Describe it like you would to a friend. The assistant drafts the page; you review before anything goes live.</p>
        </div>
        <form onSubmit={create} className="space-y-3 p-6 sm:p-8">
          <label htmlFor="describe" className="sr-only">
            Describe your event
          </label>
          <textarea
            id="describe"
            className="input min-h-32 text-base"
            placeholder="e.g. Our campus winter festival is on 23 December, 4–10 PM on the Central Lawn…"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void create(e);
            }}
            disabled={creating}
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {EXAMPLES.map((example, i) => (
                <button
                  key={i}
                  type="button"
                  className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs text-slate-600 hover:border-cue-400 hover:bg-cue-50"
                  onClick={() => setText(example)}
                  disabled={creating}
                >
                  {i === 0 ? 'Try: winter festival' : 'Try: dev meetup'}
                </button>
              ))}
            </div>
            <Button type="submit" variant="cue" busy={creating} disabled={!text.trim()} icon={<Send className="size-4" />}>
              {creating ? 'Drafting your page…' : 'Draft my event'}
            </Button>
          </div>
          {createError && <ErrorNote error={createError} />}
        </form>
      </section>

      <section className="mt-10">
        <h2 className="mb-3 text-sm font-semibold tracking-wide text-slate-500 uppercase">{org.name} events</h2>
        {loading ? (
          <Spinner />
        ) : error ? (
          <ErrorNote error={error} onRetry={() => void reload()} />
        ) : !events?.length ? (
          <EmptyState icon={<CalendarPlus className="size-6" />} title="No events yet">
            Describe your first event above.
          </EmptyState>
        ) : (
          <ul className="card divide-y divide-slate-100">
            {events.map((e) => (
              <li key={e.id}>
                <Link to={`/app/events/${e.id}`} className="flex items-center gap-4 px-5 py-4 hover:bg-slate-50">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{e.title}</p>
                    <p className="text-sm text-slate-500">
                      {e.startsAt ? formatDateTime(e.startsAt) : 'No date yet'} · edited {timeAgo(e.updatedAt)}
                    </p>
                  </div>
                  {e.hasUnpublishedChanges && e.status === 'published' && <Badge tone="amber">Unpublished changes</Badge>}
                  <Badge tone={e.status === 'published' ? 'green' : 'slate'}>{e.status === 'published' ? `Live · v${e.version}` : 'Draft'}</Badge>
                  <ChevronRight className="size-4 text-slate-400" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
