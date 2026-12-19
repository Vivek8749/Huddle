/** The e-invitation being edited. Every finished change saves itself. */
import type { Invitation, OrganizerEventView } from '@huddle/contracts';
import { useEffect, useRef, useState } from 'react';
import { api } from '../../../../lib/api';

export type SaveStatus = 'saved' | 'saving' | 'error';
const SAVE_DELAY = 500;

export function useInvitation(eventId: string, stored: Invitation, onChange: (view: OrganizerEventView) => void) {
  const [invitation, setInvitation] = useState(stored);
  const [status, setStatus] = useState<SaveStatus>('saved');
  const pending = useRef<Invitation | null>(null);
  const running = useRef<Promise<boolean> | null>(null);
  const timer = useRef(0);

  // Take changes made elsewhere, such as an AI rewrite, unless there is something newer here.
  useEffect(() => {
    if (!pending.current) setInvitation(stored);
  }, [stored]);

  async function drain(): Promise<boolean> {
    while (pending.current) {
      const next = pending.current;
      pending.current = null;
      setStatus('saving');
      try {
        const view = await api.saveInvitation(eventId, next);
        // A newer edit is waiting: leave it on screen.
        if (!pending.current) onChange(view);
      } catch {
        pending.current ??= next;
        setStatus('error');
        return false;
      }
    }
    setStatus('saved');
    return true;
  }

  /** Saves anything outstanding now. Resolves to false if that failed. */
  function flush(): Promise<boolean> {
    window.clearTimeout(timer.current);
    running.current ??= drain().finally(() => {
      running.current = null;
    });
    return running.current;
  }

  function change(next: Invitation) {
    pending.current = next;
    setInvitation(next);
    setStatus('saving');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), SAVE_DELAY);
  }

  const latestFlush = useRef(flush);
  latestFlush.current = flush;
  useEffect(
    () => () => {
      if (pending.current) void latestFlush.current();
    },
    [],
  );

  return { invitation, status, change, flush };
}
