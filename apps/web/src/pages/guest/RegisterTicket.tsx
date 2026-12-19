import { NEEDS, type Need, type PublicEventView } from '@huddle/contracts';
import { Accessibility, Armchair, CalendarPlus, Check, Hand, Loader2, Minus, Plus, VolumeX } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { ErrorNote } from '../../components/ui';
import { api, calendarUrl } from '../../lib/api';
import { Barcode, TicketShell } from './TicketShell';

const storageKey = (slug: string) => `huddle.registered.${slug}`;
const legacyStorageKey = (slug: string) => `oncue.registered.${slug}`;

function readRegistration(slug: string): string | null {
  const current = localStorage.getItem(storageKey(slug));
  if (current) return current;
  const legacy = localStorage.getItem(legacyStorageKey(slug));
  return legacy;
}

type Props =
  | { view: PublicEventView; onRegistered: () => void; preview?: false }
  | { view: Pick<PublicEventView, 'slug' | 'details' | 'registration'>; preview: true };

/** Access needs a guest can tick on the ticket. */
const NEED_TICKS = [
  ['stepFree', Accessibility],
  ['quietSpace', VolumeX],
  ['reservedSeating', Armchair],
  ['signLanguage', Hand],
] as const satisfies ReadonlyArray<readonly [Need, typeof Accessibility]>;

/** Registering is filling in your own ticket. Its colours and type come from the page's theme. */
export function RegisterTicket(props: Props) {
  const { view } = props;
  const preview = props.preview === true;
  const [done, setDone] = useState<string | null>(() => (preview ? null : readRegistration(view.slug)));
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [partySize, setPartySize] = useState(1);
  const [needs, setNeeds] = useState<Need[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reg = view.registration;
  const most = Math.max(1, Math.min(10, reg.remaining ?? 10));
  // Places can run out while the form is open.
  const people = Math.min(partySize, most);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (preview) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.register(view.slug, { name, email, partySize: people, needs, note });
      localStorage.setItem(storageKey(view.slug), res.registration.name);
      setDone(res.registration.name);
      if (!preview && 'onRegistered' in props) props.onRegistered();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const calendar = !preview && (
    <a href={calendarUrl(view.slug)} className="tk-calendar">
      <CalendarPlus aria-hidden /> Add to calendar
    </a>
  );

  if (done) {
    return (
      <TicketShell
        details={view.details}
        stub={
          <>
            <Check className="tk-tick" strokeWidth={3} aria-hidden />
            <Barcode />
            {calendar}
          </>
        }
      >
        <div className="tk-done" role="status">
          <p className="tk-stamp">You’re in, {done.split(' ')[0]}!</p>
          <p>If the time or venue changes, we’ll email you. Keep this link handy for the latest details.</p>
        </div>
      </TicketShell>
    );
  }

  if (!reg.open) {
    return (
      <TicketShell
        details={view.details}
        stub={
          <>
            <Barcode />
            {calendar}
          </>
        }
      >
        <p className="tk-closed">{reg.reason}</p>
      </TicketShell>
    );
  }

  return (
    <TicketShell
      details={view.details}
      topLine={reg.remaining === null ? undefined : `${reg.remaining} ${reg.remaining === 1 ? 'place' : 'places'} left`}
      onSubmit={submit}
      stub={
        <>
          <div className="tk-admit" role="group" aria-label="Number of people, including you">
            <span className="tk-small">Admit</span>
            <div>
              <button type="button" aria-label="One person fewer" disabled={people <= 1} onClick={() => setPartySize(people - 1)}>
                <Minus aria-hidden />
              </button>
              <output>{people}</output>
              <button type="button" aria-label="One person more" disabled={people >= most} onClick={() => setPartySize(people + 1)}>
                <Plus aria-hidden />
              </button>
            </div>
            <span className="tk-fine">{people === 1 ? 'Just you' : `You and ${people - 1} more`}</span>
          </div>
          <Barcode />
          <button type="submit" className="tk-go" disabled={busy || preview}>
            {busy && <Loader2 className="animate-spin" aria-hidden />} Register
          </button>
          {preview ? <span className="tk-fine">Preview only</span> : calendar}
        </>
      }
    >
      <div className="tk-lines">
        <label>
          <span className="tk-small">Name</span>
          <input id="reg-name" required maxLength={120} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          <span className="tk-small">Email</span>
          <input
            id="reg-email"
            required
            type="email"
            autoComplete="email"
            aria-describedby="reg-hint"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
      </div>
      <fieldset className="tk-needs" aria-describedby="reg-hint">
        <legend className="tk-small">Access needs, if any</legend>
        {NEED_TICKS.map(([n, Icon]) => (
          <label key={n}>
            <input type="checkbox" checked={needs.includes(n)} onChange={(e) => setNeeds(e.target.checked ? [...needs, n] : needs.filter((x) => x !== n))} />
            {needs.includes(n) ? <Check strokeWidth={3} aria-hidden /> : <Icon aria-hidden />}
            {NEEDS[n]}
          </label>
        ))}
      </fieldset>
      <div className="tk-lines is-single">
        <label>
          <span className="tk-small">Note for the organizer, if any</span>
          <input id="reg-note" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
      </div>
      {error && <ErrorNote error={error} />}
      <p id="reg-hint" className="tk-fine">
        We’ll only email you about changes to this event, with access details if the venue moves.
      </p>
    </TicketShell>
  );
}
