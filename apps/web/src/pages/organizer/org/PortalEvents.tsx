/** Choose which of your personal events the organization's portal lists. */
import { type EventSummary, formatDateTime } from '@huddle/contracts';
import { Check, Plus } from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, ErrorNote, useToast } from '../../../components/ui';
import { api } from '../../../lib/api';
import { useLoad } from '../../../lib/hooks';

/** The organizer's events that no portal lists. */
export function usePersonalEvents() {
  const { data, setData } = useLoad(() => api.listEvents(), []);
  return { personal: data?.filter((e) => !e.orgSlug) ?? [], setEvents: setData };
}

export function EventPicker({ events, skipped, onChange }: { events: EventSummary[]; skipped: string[]; onChange: (skipped: string[]) => void }) {
  return (
    <div className="org-events" role="group" aria-label="Events for the portal">
      {events.map((e) => {
        const on = !skipped.includes(e.id);
        return (
          <button key={e.id} type="button" aria-pressed={on} onClick={() => onChange(on ? [...skipped, e.id] : skipped.filter((id) => id !== e.id))}>
            <span className="org-events__mark">{on ? <Check aria-hidden /> : <Plus aria-hidden />}</span>
            <span className="org-events__text">
              <b>{e.title}</b>
              <small>{e.startsAt ? formatDateTime(e.startsAt) : 'Date to be confirmed'}</small>
            </span>
            <Badge tone={e.status === 'published' ? 'green' : 'slate'}>{e.status === 'published' ? 'Live' : 'Draft'}</Badge>
          </button>
        );
      })}
    </div>
  );
}

/** Shown while some events aren't on the portal, such as ones made before the organization. */
export function AddEventsPanel({ onAdded }: { onAdded: () => void }) {
  const toast = useToast();
  const { personal, setEvents } = usePersonalEvents();
  const [skipped, setSkipped] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!personal.length) return null;
  const chosen = personal.filter((e) => !skipped.includes(e.id));

  async function add() {
    setBusy(true);
    setError(null);
    try {
      setEvents((await api.addOrgEvents(chosen.map((e) => e.id))).events);
      onAdded();
      toast(chosen.length === 1 ? 'Event added to your portal' : `${chosen.length} events added to your portal`, 'success');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="org-panel is-notice" id="add-events" aria-labelledby="add-events-title">
      <h2 id="add-events-title">Not on your portal yet</h2>
      <p>Guests will find these on the portal once they’re live, and your teammates can manage them. Links you’ve already shared keep working.</p>
      <EventPicker events={personal} skipped={skipped} onChange={setSkipped} />
      {error && <ErrorNote error={error} />}
      <Button className="org-main" busy={busy} disabled={!chosen.length} onClick={() => void add()}>
        Add {chosen.length === 1 ? '1 event' : `${chosen.length} events`}
      </Button>
    </section>
  );
}
