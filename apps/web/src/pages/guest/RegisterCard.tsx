import { NEEDS, type Need, type PublicEventView } from '@huddle/contracts';
import { CalendarPlus, CheckCircle2, Ticket } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Button, ErrorNote } from '../../components/ui';
import { api, calendarUrl } from '../../lib/api';

const storageKey = (slug: string) => `huddle.registered.${slug}`;
const legacyStorageKey = (slug: string) => `oncue.registered.${slug}`;

function readRegistration(slug: string): string | null {
  const current = localStorage.getItem(storageKey(slug));
  if (current) return current;
  const legacy = localStorage.getItem(legacyStorageKey(slug));
  return legacy;
}

type RegisterCardProps =
  | { view: PublicEventView; onRegistered: () => void; preview?: false }
  | { view: Pick<PublicEventView, 'slug' | 'registration'>; preview: true };

export function RegisterCard(props: RegisterCardProps) {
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

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (preview) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.register(view.slug, { name, email, partySize, needs, note });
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
    <a
      href={calendarUrl(view.slug)}
      className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700 underline-offset-2 hover:underline"
    >
      <CalendarPlus className="size-4" /> Add to calendar
    </a>
  );

  if (done) {
    return (
      <div id="register" className="card space-y-3 p-5">
        <p className="flex items-center gap-2 text-lg font-semibold text-emerald-700">
          <CheckCircle2 className="size-5" /> You’re registered{done ? `, ${done.split(' ')[0]}` : ''}!
        </p>
        <p className="text-sm text-slate-600">
          If the time or venue changes, we’ll email you. This page always shows the latest details, so keep the link
          handy.
        </p>
        {calendar}
      </div>
    );
  }

  return (
    <form id="register" onSubmit={submit} className="card space-y-4 p-5">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Ticket className="size-5 text-cue-600" /> Register
        </h2>
        {reg.remaining !== null && reg.open && <p className="text-sm text-slate-500">{reg.remaining} places left</p>}
        {preview && (
          <p className="mt-2 rounded-lg bg-slate-100 p-2 text-xs text-slate-500">
            Registration preview · submissions are disabled
          </p>
        )}
      </div>
      {!reg.open ? (
        <p className="rounded-xl bg-slate-100 p-3 text-sm text-slate-700">{reg.reason}</p>
      ) : (
        <>
          <div>
            <label className="label" htmlFor="reg-name">
              Name
            </label>
            <input
              id="reg-name"
              required
              autoComplete="name"
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="reg-email">
              Email
            </label>
            <input
              id="reg-email"
              required
              type="email"
              autoComplete="email"
              className="input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <p className="mt-1 text-xs text-slate-500">Only used to tell you about changes to this event.</p>
          </div>
          <div>
            <label className="label" htmlFor="reg-party">
              People (including you)
            </label>
            <select
              id="reg-party"
              className="input"
              value={partySize}
              onChange={(e) => setPartySize(Number(e.target.value))}
            >
              {Array.from({ length: Math.min(10, reg.remaining ?? 10) }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
          <fieldset>
            <legend className="label">Access needs (optional)</legend>
            <p className="mb-2 text-xs text-slate-500">
              If plans change, we’ll send you the access details for the new place.
            </p>
            <div className="space-y-1.5">
              {(Object.keys(NEEDS) as Need[])
                .filter((n) => n !== 'other')
                .map((n) => (
                  <label key={n} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="size-4 accent-amber-500"
                      checked={needs.includes(n)}
                      onChange={(e) => setNeeds(e.target.checked ? [...needs, n] : needs.filter((x) => x !== n))}
                    />
                    {NEEDS[n]}
                  </label>
                ))}
            </div>
          </fieldset>
          <div>
            <label className="label" htmlFor="reg-note">
              Anything else? (optional)
            </label>
            <input
              id="reg-note"
              className="input"
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          {error && <ErrorNote error={error} />}
          <Button type="submit" variant="cue" busy={busy} disabled={preview} className="w-full">
            Register
          </Button>
        </>
      )}
      <div className="border-t border-slate-100 pt-3">{calendar}</div>
    </form>
  );
}
