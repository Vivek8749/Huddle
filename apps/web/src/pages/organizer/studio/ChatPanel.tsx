import type { AssistResponse, ChatMessage } from '@huddle/contracts';
import {
  Accessibility,
  ArrowUp,
  CalendarClock,
  Check,
  CircleAlert,
  CircleHelp,
  DoorClosed,
  MapPin,
  MessageSquareHeart,
  Sparkles,
  X,
} from 'lucide-react';
import { type FormEvent, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { cx } from '../../../components/ui';
import { api } from '../../../lib/api';
import './assistant.css';

interface Idea {
  icon: ReactNode;
  title: string;
  prompt: string;
}

const LIVE_IDEAS: Idea[] = [
  { icon: <MapPin />, title: 'Move it indoors', prompt: 'Move the performance indoors.' },
  { icon: <CalendarClock />, title: 'Shift the time', prompt: 'Move the start time 30 minutes later.' },
  { icon: <Accessibility />, title: 'Access & parking', prompt: 'Add a note about parking and accessibility.' },
  { icon: <DoorClosed />, title: 'Close registration', prompt: 'Close registration at noon on the day.' },
];
const DRAFT_IDEAS: Idea[] = [
  { icon: <MessageSquareHeart />, title: 'Welcome guests', prompt: 'Add a welcome note for guests.' },
  { icon: <CalendarClock />, title: 'Add to the schedule', prompt: 'Add a hot chocolate stall at 5 PM.' },
  { icon: <Accessibility />, title: 'Access & parking', prompt: 'Add a note about parking and accessibility.' },
  { icon: <DoorClosed />, title: 'Set a cut-off', prompt: 'Close registration at noon on the day.' },
];

export function ChatPanel({
  eventId,
  messages,
  isPublished,
  onResponse,
  onClose,
}: {
  eventId: string;
  messages: ChatMessage[];
  isPublished: boolean;
  onResponse: (res: AssistResponse) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const thread = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const ideas = isPublished ? LIVE_IDEAS : DRAFT_IDEAS;
  const empty = messages.length === 0 && !pending;

  useEffect(() => {
    thread.current?.scrollTo({ top: thread.current.scrollHeight, behavior: 'smooth' });
  }, [messages.length, pending]);

  // Grow with the message; the stylesheet caps the height.
  useLayoutEffect(() => {
    const box = input.current;
    if (!box) return;
    box.style.height = 'auto';
    box.style.height = `${box.scrollHeight}px`;
  }, [text]);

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
  // An idea fills the box rather than sending, so it can be edited first.
  const pick = (prompt: string) => {
    setText(prompt);
    input.current?.focus();
  };

  return (
    <div className="assistant">
      <header className="assistant-head">
        <span className="assistant-mark">
          <Sparkles />
        </span>
        <h2>Assistant</h2>
        <span className="assistant-note">Edits the draft only</span>
        <button type="button" onClick={onClose} aria-label="Close assistant" title="Close assistant">
          <X />
        </button>
      </header>

      <div ref={thread} className="assistant-thread" aria-live="polite">
        {empty && (
          <div className="assistant-empty">
            <p className="assistant-hello">What’s changing?</p>
            <p>Say it in your own words. You check the result before guests see anything.</p>
            <div className="assistant-ideas">
              {ideas.map((idea) => (
                <button key={idea.title} type="button" onClick={() => pick(idea.prompt)}>
                  {idea.icon}
                  <strong>{idea.title}</strong>
                  <span>{idea.prompt}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m) => (
          <Message key={m.id} message={m} />
        ))}
        {pending && (
          <>
            <Message message={{ id: 'pending', eventId, role: 'user', text: pending, createdAt: '' }} />
            <p className="assistant-typing">
              <i />
              <i />
              <i />
              Updating the draft…
            </p>
          </>
        )}
      </div>

      <form onSubmit={submit} className="assistant-composer">
        {!empty && !pending && !text && (
          <div className="assistant-chips">
            {ideas.map((idea) => (
              <button key={idea.title} type="button" onClick={() => pick(idea.prompt)}>
                {idea.title}
              </button>
            ))}
          </div>
        )}
        {error && (
          <p className="assistant-error" role="alert">
            <CircleAlert /> {error}
          </p>
        )}
        <div className="assistant-box">
          <label htmlFor="chat-input" className="sr-only">
            Message the assistant
          </label>
          <textarea
            ref={input}
            id="chat-input"
            rows={1}
            placeholder="Describe a change…"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send(text);
              }
            }}
            disabled={!!pending}
          />
          <button type="submit" disabled={!text.trim() || !!pending} aria-label="Send" title="Send">
            <ArrowUp />
          </button>
        </div>
      </form>
    </div>
  );
}

function Message({ message: m }: { message: ChatMessage }) {
  if (m.role === 'user') return <p className="assistant-mine">{m.text}</p>;
  return (
    <div className={cx('assistant-reply', m.error && 'is-error')}>
      <p>
        {m.error && <CircleAlert />}
        {m.text}
      </p>
      {!!m.changeSummary?.length && (
        <ul className="assistant-changes" aria-label="Changed in the draft">
          {m.changeSummary.map((change, i) => (
            <li key={i}>
              <Check /> {change}
            </li>
          ))}
        </ul>
      )}
      {!!m.followUps?.length && (
        <ul className="assistant-questions" aria-label="Still to answer">
          {m.followUps.map((question) => (
            <li key={question}>
              <CircleHelp /> {question}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
