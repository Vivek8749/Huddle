import type { EventSummary, GuestQuestion } from '@huddle/contracts';
import { MessageCircleQuestion, Send } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { api, type CrewAccess } from '../lib/api';
import { useInterval, useLoad } from '../lib/hooks';
import { Badge, Button, ErrorNote, Spinner } from './ui';

export function useQuestions(eventId?: string, crew?: CrewAccess) {
  const inbox = useLoad(() => api.questions(eventId, crew), [eventId, crew?.staffId, crew?.token]);
  useInterval(() => void inbox.reload(true), 8000);
  return { ...inbox, pending: inbox.data?.filter(q => !q.answer).length ?? 0 };
}

type Inbox = ReturnType<typeof useQuestions>;

export function QuestionInbox({ inbox, eventId, crew }: { inbox: Inbox; eventId?: string; crew?: CrewAccess }) {
  const [answered, setAnswered] = useState(false);
  const rows = inbox.data?.filter(q => Boolean(q.answer) === answered) ?? [];
  async function reply(id: string, text: string) {
    try {
      await api.answer(id, text, eventId, crew);
    } finally {
      await inbox.reload(true);
    }
  }
  return (
    <section className="mx-auto w-full max-w-3xl space-y-4 text-slate-900">
      <div className="flex items-center gap-2">
        <MessageCircleQuestion className="size-5" />
        <h2 className="text-lg font-semibold">{eventId ? 'Guest questions' : 'Portal questions'}</h2>
        <Badge tone={inbox.pending ? 'amber' : 'slate'}>{inbox.pending} open</Badge>
      </div>
      <p className="text-sm text-slate-600">Replies go directly to the guest’s chat. Only one person needs to answer.</p>
      <div className="flex gap-2">
        {[false, true].map(value => (
          <button key={String(value)} type="button" aria-pressed={answered === value} onClick={() => setAnswered(value)}
            className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-semibold aria-pressed:bg-slate-900 aria-pressed:text-white">
            {value ? 'Answered' : 'Open'}
          </button>
        ))}
      </div>
      {inbox.loading ? <Spinner /> : inbox.error ? <ErrorNote error={inbox.error} onRetry={() => void inbox.reload()} /> :
        rows.length ? rows.map(row => <Question key={row.id} row={row} onReply={reply} />) :
          <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-600">
            {answered ? 'No replies yet.' : 'You’re caught up. New questions will appear here automatically.'}
          </p>}
    </section>
  );
}

function Question({ row, onReply }: { row: GuestQuestion; onReply: (id: string, answer: string) => Promise<void> }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function send(e: FormEvent) {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      await onReply(row.id, text.trim());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="card space-y-3 p-5 text-sm">
      <time className="text-xs text-slate-500">{new Date(row.createdAt).toLocaleString()}</time>
      <p className="font-semibold whitespace-pre-wrap break-words">{row.question}</p>
      {row.answer ? (
        <div className="rounded-xl bg-slate-50 p-3">
          <strong>{row.answeredBy}</strong>
          <p className="whitespace-pre-wrap break-words">{row.answer}</p>
        </div>
      ) : (
        <form onSubmit={send} className="space-y-2">
          <textarea required className="input w-full" aria-label="Your reply" placeholder="Write a reply…" rows={2}
            maxLength={2000} value={text} onChange={e => setText(e.target.value)} />
          {error && <ErrorNote error={error} />}
          <Button type="submit" size="sm" busy={busy} disabled={!text.trim()} icon={<Send className="size-4" />}>Send reply</Button>
        </form>
      )}
    </article>
  );
}

export function CrewInbox() {
  const { eventId = '', staffId = '' } = useParams();
  const crew = { staffId, token: useLocation().hash.slice(1) };
  const inbox = useQuestions(eventId, crew);
  return <main className="min-h-screen bg-orange-50 px-4 py-10"><QuestionInbox inbox={inbox} eventId={eventId} crew={crew} /></main>;
}

export function PortalQuestions({ events }: { events: EventSummary[] }) {
  const inbox = useQuestions();
  return (
    <section className="card my-4 space-y-3 p-5">
      {events.filter(e => e.openQuestions).map(e => (
        <Link key={e.id} to={`/app/events/${e.id}?tab=questions`}
          className="flex items-center justify-between gap-3 text-sm font-semibold hover:underline">
          <span className="truncate">{e.title}</span>
          <Badge tone="amber">{e.openQuestions} guest question{e.openQuestions === 1 ? '' : 's'}</Badge>
        </Link>
      ))}
      <details>
        <summary className="cursor-pointer text-sm font-semibold">Portal questions · {inbox.pending} open</summary>
        <div className="mt-4"><QuestionInbox inbox={inbox} /></div>
      </details>
    </section>
  );
}
