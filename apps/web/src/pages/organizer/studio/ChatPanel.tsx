import type { AssistResponse, ChatMessage } from '@huddle/contracts';
import { AlertTriangle, Bot, Check, HelpCircle, Send } from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Button, cx } from '../../../components/ui';
import { api } from '../../../lib/api';

const SUGGESTIONS_LIVE = ['Move the start time 30 minutes later.', 'Add a note about parking and accessibility.'];
const SUGGESTIONS_DRAFT = ['Add a welcome note for guests.', 'Close registration at noon on the day.'];

export function ChatPanel({
  eventId,
  messages,
  isPublished,
  onResponse,
}: {
  eventId: string;
  messages: ChatMessage[];
  isPublished: boolean;
  onResponse: (res: AssistResponse) => void;
}) {
  const [text, setText] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, pending]);

  async function send(message: string) {
    if (!message.trim() || pending) return;
    setPending(message);
    setText('');
    setError(null);
    try {
      onResponse(await api.sendMessage(eventId, message.trim()));
    } catch (err) {
      setError((err as Error).message);
      setText(message);
    } finally {
      setPending(null);
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void send(text);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-3">
        <Bot className="size-5 text-cue-600" />
        <div>
          <p className="text-sm font-semibold">Assistant</p>
          <p className="text-xs text-slate-500">Describe a change. Nothing goes live until you publish.</p>
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4" aria-live="polite">
        {messages.map((m) => (
          <Bubble key={m.id} message={m} />
        ))}
        {pending && (
          <>
            <Bubble message={{ id: 'pending', eventId, role: 'user', text: pending, createdAt: '' }} />
            <div className="flex items-center gap-2 text-sm text-slate-500">
              <span className="flex gap-1">
                <span className="size-1.5 animate-bounce rounded-full bg-slate-400" />
                <span className="size-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:120ms]" />
                <span className="size-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:240ms]" />
              </span>
              Updating the draft…
            </div>
          </>
        )}
        <div ref={endRef} />
      </div>

      <form onSubmit={submit} className="border-t border-slate-200 p-4">
        {!pending && messages.length < 6 && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {(isPublished ? SUGGESTIONS_LIVE : SUGGESTIONS_DRAFT).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setText(s)}
                className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-left text-xs text-slate-600 hover:border-cue-400 hover:bg-cue-50"
              >
                {s}
              </button>
            ))}
          </div>
        )}
        {error && <p className="mb-2 text-sm text-rose-700">{error}</p>}
        <div className="flex items-end gap-2">
          <label htmlFor="chat-input" className="sr-only">
            Message the assistant
          </label>
          <textarea
            id="chat-input"
            rows={2}
            className="input resize-none"
            placeholder={
              isPublished ? 'e.g. Move the 7 PM performance indoors…' : 'e.g. Add a hot chocolate stall at 5 PM…'
            }
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void send(text);
              }
            }}
            disabled={!!pending}
          />
          <Button
            type="submit"
            variant="primary"
            disabled={!text.trim() || !!pending}
            aria-label="Send"
            icon={<Send className="size-4" />}
          />
        </div>
      </form>
    </div>
  );
}

function Bubble({ message: m }: { message: ChatMessage }) {
  const mine = m.role === 'user';
  return (
    <div className={cx('flex', mine ? 'justify-end' : 'justify-start')}>
      <div
        className={cx(
          'max-w-[88%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed',
          mine
            ? 'rounded-br-md bg-slate-900 text-white'
            : m.error
              ? 'rounded-bl-md bg-rose-50 text-rose-900 ring-1 ring-rose-200'
              : 'rounded-bl-md bg-slate-100 text-slate-800',
        )}
      >
        {m.error && <AlertTriangle className="mr-1 mb-0.5 inline size-4" />}
        <p className="whitespace-pre-wrap">{m.text}</p>
        {!!m.changeSummary?.length && (
          <ul className="mt-2 space-y-1 border-t border-slate-200 pt-2 text-xs text-slate-600">
            {m.changeSummary.map((c, i) => (
              <li key={i} className="flex gap-1.5">
                <Check className="mt-0.5 size-3.5 shrink-0 text-emerald-600" /> {c}
              </li>
            ))}
          </ul>
        )}
        {!!m.followUps?.length && (
          <div className="mt-2 border-t border-slate-200 pt-2 text-xs text-slate-600">
            <p className="mb-1 font-semibold text-slate-700">Still missing:</p>
            <ul className="space-y-1">
              {m.followUps.map((q) => (
                <li key={q} className="flex gap-1.5">
                  <HelpCircle className="mt-0.5 size-3.5 shrink-0 text-cue-600" /> {q}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
