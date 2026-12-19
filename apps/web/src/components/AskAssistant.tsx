/**
 * The helper assistant on public pages: a floating "Ask" button that opens a small chat.
 * A page can recolour it with --ask-ink, --ask-ink-hover and --ask-paper.
 * Answers come only from the published details (see services/ai/huddle_ai/skills/ask.py).
 */
import type { AskResponse, AskTurn, Receipt } from '@huddle/contracts';
import { ArrowUpRight, Bot, Loader2, MessageCircleQuestion, Send, X } from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { api, type QuestionPage } from '../lib/api';
import { useInterval } from '../lib/hooks';
import { cx } from './ui';

interface Message {
  role: 'user' | 'assistant';
  text: string;
  links?: Array<{ title: string; href: string }>;
  failed?: boolean;
  offer?: string;
  receipt?: Receipt;
  human?: boolean;
  sending?: boolean;
  error?: string;
}

const HISTORY_TURNS = 6;

export function AskAssistant({
  page,
  title,
  subtitle,
  starters,
  ask,
  linkFor,
  accent = '#f59e0b',
  open: controlledOpen,
  onOpenChange,
}: {
  page: QuestionPage;
  title: string;
  subtitle: string;
  starters: string[];
  ask: (question: string, history: AskTurn[]) => Promise<AskResponse>;
  /** Turns an event slug from an answer into a link (portal answers can point at events). */
  linkFor?: (slug: string) => { title: string; href: string } | null;
  accent?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [innerOpen, setInnerOpen] = useState(false);
  const open = controlledOpen ?? innerOpen;
  const setOpen = (value: boolean) => (onOpenChange ? onOpenChange(value) : setInnerOpen(value));

  const storageKey = `huddle.questions.${page.kind}.${page.slug}`;
  const [messages, setMessages] = useState<Message[]>(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? '[]');
      return Array.isArray(saved) ? saved : [];
    } catch { return []; }
  });
  const [unread, setUnread] = useState(false);
  useEffect(() => {
    try {
      // Only the forwarded questions and their replies survive a refresh in this tab.
      sessionStorage.setItem(storageKey, JSON.stringify(messages.filter(m => m.receipt || m.human)));
    } catch { /* Private browsing may disable storage. */ }
  }, [messages, storageKey]);

  function update(i: number, patch: Partial<Message>) {
    setMessages(prev => prev.map((m, index) => index === i ? { ...m, ...patch } : m));
  }

  async function forward(i: number, question: string) {
    update(i, { sending: true, error: undefined });
    try {
      const receipt = await api.forward(page, question);
      update(i, { receipt, sending: false, offer: undefined, failed: false,
        text: `“${question}”\nSent to the event team. Keep this tab open for their reply.` });
    } catch (err) {
      update(i, { sending: false, error: (err as Error).message });
    }
  }

  useInterval(() => {
    messages.forEach(async (m, i) => {
      if (!m.receipt) return;
      try {
        const status = await api.status(page, m.receipt);
        if (status.answer) {
          update(i, { receipt: undefined, human: true, error: undefined,
            text: `“${status.question}”\n${status.answeredBy} replied\n${status.answer}` });
          if (!open) setUnread(true);
        } else if (m.error) update(i, { error: undefined });
      } catch {
        update(i, { error: 'Couldn’t check for a reply. Retrying…' });
      }
    });
  }, messages.some(m => m.receipt) ? 5000 : null);
  const [suggestions, setSuggestions] = useState(starters);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) { setUnread(false); inputRef.current?.focus(); }
  }, [open]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, busy]);

  async function send(question: string) {
    const q = question.trim();
    if (!q || busy) return;
    const history: AskTurn[] = messages
      .filter((m) => !m.failed && !m.receipt && !m.human)
      .slice(-HISTORY_TURNS)
      .map((m) => ({ role: m.role, text: m.text }));
    setMessages((prev) => [...prev, { role: 'user', text: q }]);
    setText('');
    setBusy(true);
    try {
      const res = await ask(q, history);
      const links = linkFor ? res.eventSlugs.map(linkFor).filter((l): l is { title: string; href: string } => l !== null) : [];
      setMessages((prev) => [...prev, { role: 'assistant', text: res.answer, links, offer: res.answered ? undefined : q }]);
      if (res.suggestions.length) setSuggestions(res.suggestions);
    } catch (err) {
      setMessages((prev) => [...prev, { role: 'assistant', text: (err as Error).message, failed: true, offer: q }]);
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    void send(text);
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed right-4 bottom-4 z-40 inline-flex items-center gap-2 rounded-full bg-[var(--ask-ink,#0f172a)] p-3.5 text-sm font-semibold text-white shadow-xl shadow-slate-900/20 hover:bg-[var(--ask-ink-hover,#334155)] sm:right-6 sm:bottom-6 sm:px-5 sm:py-3"
      >
        <MessageCircleQuestion className="size-5" style={{ color: accent }} aria-hidden />
        {/* Phones get a small round button, so it covers less of the page. */}
        <span className="max-sm:sr-only">{title}</span>
        {unread && <span className="rounded-full bg-amber-200 px-2 py-1 text-xs text-slate-900">New reply</span>}
      </button>
    );
  }

  return (
    <div
      role="dialog"
      aria-label={title}
      onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
      className="fixed inset-x-2 bottom-2 z-40 flex h-[min(75vh,600px)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl sm:inset-x-auto sm:right-6 sm:bottom-6 sm:w-[400px]"
    >
      <header className="flex items-center gap-3 border-b border-slate-100 bg-[var(--ask-ink,#0f172a)] px-4 py-3 text-white">
        <span className="flex size-8 items-center justify-center rounded-full bg-white/10">
          <Bot className="size-4" style={{ color: accent }} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{title}</p>
          <p className="truncate text-xs text-slate-300">{subtitle}</p>
        </div>
        <button type="button" onClick={() => setOpen(false)} className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white" aria-label="Close assistant">
          <X className="size-4" />
        </button>
      </header>

      <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto bg-[var(--ask-paper,#f8fafc)] px-4 py-4" aria-live="polite">
        {messages.length === 0 && (
          <p className="rounded-xl bg-white p-3 text-sm text-slate-600 ring-1 ring-slate-200">
            Hi! Ask me anything about the details on this page: times, venues, entrances, accessibility or registration.
          </p>
        )}
        {messages.map((m, i) => (
          <div key={i} className={cx('flex', m.role === 'user' ? 'justify-end' : 'justify-start')}>
            <div
              className={cx(
                'max-w-[85%] rounded-2xl px-3.5 py-2 text-sm whitespace-pre-wrap',
                m.role === 'user' ? 'bg-[var(--ask-ink,#0f172a)] text-white' : m.failed ? 'bg-rose-50 text-rose-800 ring-1 ring-rose-200' : 'bg-white text-slate-800 ring-1 ring-slate-200',
              )}
            >
              <span className="break-words">{m.text}</span>
              {m.offer && (
                <div className="mt-2 border-t border-slate-200 pt-2 text-slate-800">
                  <p className="font-semibold">Send this question to the organizer?</p>
                  <p className="mt-1 text-xs text-slate-600">Only this question goes to the team. An organizer or volunteer can reply here.</p>
                  <div className="mt-2 flex gap-2">
                    <button type="button" disabled={m.sending} onClick={() => void forward(i, m.offer!)}
                      className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">
                      {m.sending ? 'Sending…' : 'Send to organizer'}
                    </button>
                    <button type="button" disabled={m.sending} onClick={() => update(i, { offer: undefined, error: undefined })}
                      className="rounded-lg px-2 py-2 text-xs font-semibold hover:bg-slate-100">No thanks</button>
                  </div>
                </div>
              )}
              {m.error && <p role="alert" className="mt-1 text-xs text-rose-700">{m.error}</p>}
              {!!m.links?.length && (
                <span className="mt-2 flex flex-wrap gap-1.5">
                  {m.links.map((l) => (
                    <Link key={l.href} to={l.href} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-200">
                      {l.title} <ArrowUpRight className="size-3" aria-hidden />
                    </Link>
                  ))}
                </span>
              )}
            </div>
          </div>
        ))}
        {busy && (
          <p className="flex items-center gap-2 text-xs text-slate-500">
            <Loader2 className="size-3.5 animate-spin" aria-hidden /> Checking the latest details…
          </p>
        )}
      </div>

      {suggestions.length > 0 && (
        <div className="flex gap-2 overflow-x-auto border-t border-slate-100 bg-white px-3 pt-2.5 [scrollbar-width:none]">
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              disabled={busy}
              onClick={() => void send(s)}
              className="shrink-0 rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-600 hover:border-slate-400 disabled:opacity-50"
            >
              {s}
            </button>
          ))}
        </div>
      )}
      <form onSubmit={submit} className="flex items-center gap-2 bg-white p-3">
        <label htmlFor="ask-input" className="sr-only">
          Your question
        </label>
        <input
          id="ask-input"
          ref={inputRef}
          className="input flex-1"
          placeholder="Ask a question…"
          maxLength={500}
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={busy}
          autoComplete="off"
        />
        <button
          type="submit"
          disabled={busy || !text.trim()}
          className="rounded-xl bg-[var(--ask-ink,#0f172a)] p-2.5 text-white hover:bg-[var(--ask-ink-hover,#334155)] disabled:bg-slate-300"
          aria-label="Send question"
        >
          <Send className="size-4" />
        </button>
      </form>
      <p className="bg-white px-4 pb-2 text-[11px] text-slate-400">AI answers use only the organizer’s published details.</p>
    </div>
  );
}
