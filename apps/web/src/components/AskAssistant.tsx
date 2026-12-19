/**
 * The helper assistant on public pages: a floating "Ask" button that opens a small chat.
 * A page can recolour it with --ask-ink, --ask-ink-hover and --ask-paper.
 * Answers come only from the published details (see services/ai/huddle_ai/skills/ask.py).
 */
import type { AskResponse, AskTurn } from '@huddle/contracts';
import { ArrowUpRight, Bot, Loader2, MessageCircleQuestion, Send, X } from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { cx } from './ui';

interface Message {
  role: 'user' | 'assistant';
  text: string;
  links?: Array<{ title: string; href: string }>;
  failed?: boolean;
}

const HISTORY_TURNS = 6;

export function AskAssistant({
  title,
  subtitle,
  starters,
  ask,
  linkFor,
  accent = '#f59e0b',
  open: controlledOpen,
  onOpenChange,
}: {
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

  const [messages, setMessages] = useState<Message[]>([]);
  const [suggestions, setSuggestions] = useState(starters);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, busy]);

  async function send(question: string) {
    const q = question.trim();
    if (!q || busy) return;
    const history: AskTurn[] = messages
      .filter((m) => !m.failed)
      .slice(-HISTORY_TURNS)
      .map((m) => ({ role: m.role, text: m.text }));
    setMessages((prev) => [...prev, { role: 'user', text: q }]);
    setText('');
    setBusy(true);
    try {
      const res = await ask(q, history);
      const links = linkFor ? res.eventSlugs.map(linkFor).filter((l): l is { title: string; href: string } => l !== null) : [];
      setMessages((prev) => [...prev, { role: 'assistant', text: res.answer, links }]);
      if (res.suggestions.length) setSuggestions(res.suggestions);
    } catch (err) {
      setMessages((prev) => [...prev, { role: 'assistant', text: (err as Error).message, failed: true }]);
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
              {m.text}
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
