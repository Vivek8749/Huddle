/** Collects email addresses as chips and sends the invitation to them. */
import { Send, X } from 'lucide-react';
import { type ClipboardEvent, type KeyboardEvent, useRef, useState } from 'react';
import { cx, useToast } from '../../../../components/ui';
import { api } from '../../../../lib/api';

const MAX = 50;
const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>.]{2,}$/;
const split = (text: string) =>
  text
    .split(/[\s,;]+/)
    .map((part) => part.replace(/^[<"'(]+|[>"')]+$/g, '').toLowerCase())
    .filter(Boolean);

export function EmailInvites({ eventId, beforeSend }: { eventId: string; beforeSend: () => Promise<boolean> }) {
  const toast = useToast();
  const [emails, setEmails] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const all = [...new Set([...emails, ...split(text)])];
  const wrong = all.filter((email) => !EMAIL.test(email));
  const ready = all.length > 0 && !wrong.length && all.length <= MAX;

  function add(value: string) {
    setEmails((current) => [...new Set([...current, ...split(value)])]);
    setText('');
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (['Enter', ',', ';', ' '].includes(event.key)) {
      event.preventDefault();
      add(text);
    } else if (event.key === 'Backspace' && !text) {
      setEmails((current) => current.slice(0, -1));
    }
  }

  function onPaste(event: ClipboardEvent<HTMLInputElement>) {
    const pasted = event.clipboardData.getData('text');
    // A list copied from a sheet or an email. Names next to the addresses are left out.
    const found = split(pasted).filter((part) => part.includes('@'));
    if (found.length < 2) return;
    event.preventDefault();
    add(found.join(' '));
  }

  async function send() {
    setEmails(all);
    setText('');
    setBusy(true);
    try {
      if (!(await beforeSend())) throw new Error('The card could not be saved, so nothing was sent. Try again.');
      const { queued } = await api.sendInvitations(eventId, all);
      toast(`Sending ${queued} invitation${queued === 1 ? '' : 's'}`, 'success');
      setEmails([]);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="invite-emails" onClick={(event) => event.target === event.currentTarget && input.current?.focus()}>
        {emails.map((email) => (
          <span key={email} className={cx('invite-email', !EMAIL.test(email) && 'is-wrong')}>
            <span>{email}</span>
            <button
              type="button"
              aria-label={`Remove ${email}`}
              onClick={() => setEmails((current) => current.filter((other) => other !== email))}
            >
              <X />
            </button>
          </span>
        ))}
        <input
          ref={input}
          type="text"
          inputMode="email"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-label="Email addresses"
          placeholder={emails.length ? 'Add another' : 'Type or paste email addresses'}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          onBlur={() => text && add(text)}
        />
      </div>
      {wrong.length > 0 && !text && (
        <p className="invite-problem" role="alert">
          Check {wrong.length === 1 ? `“${wrong[0]}”` : `the ${wrong.length} addresses in red`}. It should look like name@example.com.
        </p>
      )}
      {all.length > MAX && (
        <p className="invite-problem" role="alert">
          You can send {MAX} at a time. Remove {all.length - MAX} to continue.
        </p>
      )}
      <button type="button" className="invite-send" disabled={!ready || busy} onClick={() => void send()}>
        <Send aria-hidden />
        {busy ? 'Sending…' : all.length ? `Send ${all.length} invitation${all.length === 1 ? '' : 's'}` : 'Send invitations'}
      </button>
    </>
  );
}
