/**
 * "Details" tab: edit everything on the page by hand, for organizers who'd rather fill in a form
 * than chat. Saves to the draft; published events go through the usual review-and-publish step,
 * so guests still get a clear "what changed" notice.
 */
import { type EventDetails, EventDetailsSchema, type Location, type OrganizerEventView, type Session } from '@huddle/contracts';
import { CalendarClock, ClipboardList, Info, MapPin, Plus, Ticket, Trash2 } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { Button, cx, ErrorNote, useToast } from '../../../components/ui';
import { api } from '../../../lib/api';

const TIMEZONES = ['UTC', 'Asia/Kolkata', 'Europe/London', 'Europe/Berlin', 'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'Asia/Singapore', 'Australia/Sydney'];
const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

/** Drop blank lines from list fields before saving. */
function clean(d: EventDetails): EventDetails {
  const tidy = (xs: string[]) => xs.map((x) => x.trim()).filter(Boolean);
  return {
    ...d,
    contactEmail: d.contactEmail?.trim() || null,
    guestNotes: tidy(d.guestNotes),
    locations: d.locations.map((l) => ({ ...l, accessibility: tidy(l.accessibility) })),
    sessions: d.sessions.map((s) => ({ ...s, host: s.host?.trim() || null })),
  };
}

export function ContentTab({ view, onChange }: { view: OrganizerEventView; onChange: (v: OrganizerEventView) => void }) {
  const toast = useToast();
  const source = view.event.draft ?? view.event.published!;
  const [form, setForm] = useState<EventDetails>(source);
  const [base, setBase] = useState<EventDetails>(source);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(form) !== JSON.stringify(base);
  const live = view.event.status === 'published';

  // Chat edits change the draft too: follow them unless there are unsaved edits here.
  useEffect(() => {
    if (JSON.stringify(source) === JSON.stringify(base)) return;
    setBase(source);
    if (!dirty) setForm(source);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(source)]);

  const set = (p: Partial<EventDetails>) => setForm((f) => ({ ...f, ...p }));
  const setLoc = (i: number, p: Partial<Location>) => set({ locations: form.locations.map((l, k) => (k === i ? { ...l, ...p } : l)) });
  const setSes = (i: number, p: Partial<Session>) => set({ sessions: form.sessions.map((s, k) => (k === i ? { ...s, ...p } : s)) });

  function addLocation() {
    set({ locations: [...form.locations, { id: newId('place'), name: '', address: '', entrance: '', accessibility: [], indoor: false }] });
  }
  function removeLocation(i: number) {
    const loc = form.locations[i]!;
    const users = form.sessions.filter((s) => s.locationId === loc.id);
    if (users.length) {
      toast(`Move “${users[0]!.title}” to another place first.`, 'error');
      return;
    }
    set({ locations: form.locations.filter((_, k) => k !== i) });
  }
  function addSession() {
    const last = form.sessions.at(-1);
    set({
      sessions: [
        ...form.sessions,
        {
          id: newId('session'),
          title: '',
          startsAt: last?.endsAt ?? form.startsAt,
          endsAt: last?.endsAt ?? form.startsAt,
          locationId: form.locations[0]?.id ?? '',
          description: '',
          host: null,
        },
      ],
    });
  }

  async function save() {
    const details = clean(form);
    const parsed = EventDetailsSchema.safeParse(details);
    if (!parsed.success) {
      setErrors(parsed.error.issues.slice(0, 6).map((i) => `${describe(i.path, details)}: ${i.message}`));
      return;
    }
    setErrors([]);
    setBusy(true);
    try {
      const next = await api.saveDraft(view.event.id, parsed.data);
      const saved = next.event.draft ?? parsed.data;
      setBase(saved);
      setForm(saved);
      onChange(next);
      toast(live ? 'Saved. Press “Review & publish update” when you’re ready to tell guests.' : 'Saved', 'success');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pb-24">
      <div className="mx-auto max-w-3xl space-y-4 px-5 py-4">
        <p className="flex gap-2 rounded-xl bg-slate-100 p-3 text-sm text-slate-600">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          Prefer typing to chatting? Edit anything here.{live && ' Guests see your changes after you review and publish them.'}
        </p>

        <Section icon={<ClipboardList className="size-4" />} title="The basics">
          <Field label="Event name">
            <input className="input" maxLength={200} value={form.title} onChange={(e) => set({ title: e.target.value })} />
          </Field>
          <Field label="One-line tagline">
            <input className="input" maxLength={300} value={form.tagline} onChange={(e) => set({ tagline: e.target.value })} />
          </Field>
          <Field label="About the event">
            <textarea className="input" rows={4} maxLength={5000} value={form.description} onChange={(e) => set({ description: e.target.value })} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Hosted by">
              <input className="input" maxLength={200} value={form.hostName} onChange={(e) => set({ hostName: e.target.value })} />
            </Field>
            <Field label="Contact email for guests">
              <input className="input" type="email" maxLength={320} value={form.contactEmail ?? ''} onChange={(e) => set({ contactEmail: e.target.value })} />
            </Field>
            <Field label="Starts">
              <input className="input" type="datetime-local" value={form.startsAt} onChange={(e) => set({ startsAt: e.target.value })} />
            </Field>
            <Field label="Ends">
              <input className="input" type="datetime-local" value={form.endsAt} onChange={(e) => set({ endsAt: e.target.value })} />
            </Field>
            <Field label="Time zone">
              <input className="input" list="tz-list" maxLength={64} value={form.timezone} onChange={(e) => set({ timezone: e.target.value })} />
              <datalist id="tz-list">
                {TIMEZONES.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </Field>
          </div>
        </Section>

        <Section icon={<MapPin className="size-4" />} title="Places" action={<AddButton onClick={addLocation}>Add a place</AddButton>}>
          {form.locations.length === 0 && <p className="text-sm text-slate-500">Add at least one place so sessions have somewhere to happen.</p>}
          {form.locations.map((l, i) => (
            <div key={l.id} className="space-y-3 rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200">
              <div className="flex items-start gap-2">
                <Field label="Name" className="flex-1">
                  <input className="input" maxLength={200} value={l.name} onChange={(e) => setLoc(i, { name: e.target.value })} placeholder="e.g. Main Quad" />
                </Field>
                <RemoveButton label="Remove place" onClick={() => removeLocation(i)} />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Address">
                  <input className="input" maxLength={500} value={l.address} onChange={(e) => setLoc(i, { address: e.target.value })} />
                </Field>
                <Field label="Which entrance?">
                  <input className="input" maxLength={500} value={l.entrance} onChange={(e) => setLoc(i, { entrance: e.target.value })} placeholder="e.g. North doors, by the café" />
                </Field>
              </div>
              <Field label="Accessibility (one per line)">
                <textarea
                  className="input"
                  rows={2}
                  value={l.accessibility.join('\n')}
                  onChange={(e) => setLoc(i, { accessibility: e.target.value.split('\n').slice(0, 20) })}
                  placeholder={'Step-free entrance on the east side\nQuiet room on floor 2'}
                />
              </Field>
              <label className="inline-flex items-center gap-2 text-sm">
                <input type="checkbox" checked={l.indoor} onChange={(e) => setLoc(i, { indoor: e.target.checked })} className="accent-cue-500" /> Indoors
              </label>
            </div>
          ))}
        </Section>

        <Section
          icon={<CalendarClock className="size-4" />}
          title="Schedule"
          action={
            <AddButton onClick={addSession} disabled={form.locations.length === 0}>
              Add a session
            </AddButton>
          }
        >
          {form.sessions.length === 0 && <p className="text-sm text-slate-500">No sessions yet.</p>}
          {form.sessions.map((s, i) => (
            <div key={s.id} className="space-y-3 rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200">
              <div className="flex items-start gap-2">
                <Field label="What’s happening" className="flex-1">
                  <input className="input" maxLength={200} value={s.title} onChange={(e) => setSes(i, { title: e.target.value })} placeholder="e.g. A cappella showcase" />
                </Field>
                <RemoveButton label="Remove session" onClick={() => set({ sessions: form.sessions.filter((_, k) => k !== i) })} />
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Starts">
                  <input className="input" type="datetime-local" value={s.startsAt} onChange={(e) => setSes(i, { startsAt: e.target.value })} />
                </Field>
                <Field label="Ends">
                  <input className="input" type="datetime-local" value={s.endsAt} onChange={(e) => setSes(i, { endsAt: e.target.value })} />
                </Field>
                <Field label="Where">
                  <select className="input" value={s.locationId} onChange={(e) => setSes(i, { locationId: e.target.value })}>
                    {form.locations.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name || 'Unnamed place'}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <div className="grid gap-3 sm:grid-cols-[1fr_2fr]">
                <Field label="Host (optional)">
                  <input className="input" maxLength={200} value={s.host ?? ''} onChange={(e) => setSes(i, { host: e.target.value })} />
                </Field>
                <Field label="Short description (optional)">
                  <input className="input" maxLength={2000} value={s.description} onChange={(e) => setSes(i, { description: e.target.value })} />
                </Field>
              </div>
            </div>
          ))}
        </Section>

        <Section icon={<Info className="size-4" />} title="Good to know">
          <Field label="Notes for guests (one per line)">
            <textarea
              className="input"
              rows={4}
              value={form.guestNotes.join('\n')}
              onChange={(e) => set({ guestNotes: e.target.value.split('\n').slice(0, 20) })}
              placeholder={'Dress warmly: it’s outdoors\nFree hot chocolate until 7 pm'}
            />
          </Field>
        </Section>

        <Section icon={<Ticket className="size-4" />} title="Registration">
          <label className="inline-flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.registration.enabled}
              onChange={(e) => set({ registration: { ...form.registration, enabled: e.target.checked } })}
              className="accent-cue-500"
            />
            Let guests register on the page
          </label>
          {form.registration.enabled && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Capacity (blank for no limit)">
                <input
                  className="input"
                  type="number"
                  min={1}
                  value={form.registration.capacity ?? ''}
                  onChange={(e) => set({ registration: { ...form.registration, capacity: e.target.value ? Math.max(1, Math.round(Number(e.target.value))) : null } })}
                />
              </Field>
              <Field label="Registration closes (optional)">
                <input
                  className="input"
                  type="datetime-local"
                  value={form.registration.deadline ?? ''}
                  onChange={(e) => set({ registration: { ...form.registration, deadline: e.target.value || null } })}
                />
              </Field>
            </div>
          )}
        </Section>

        {errors.length > 0 && <ErrorNote error={`Please fix: ${errors.join(' · ')}`} />}
      </div>

      {dirty && (
        <div className="sticky bottom-0 z-20 border-t border-slate-200 bg-white/95 px-5 py-3 backdrop-blur">
          <div className="mx-auto flex max-w-3xl items-center gap-3">
            <p className="flex-1 text-sm text-slate-600">You have unsaved changes.</p>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setForm(base);
                setErrors([]);
              }}
            >
              Undo
            </Button>
            <Button variant="cue" busy={busy} onClick={() => void save()}>
              Save changes
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** "Session “Showcase” · ends" from a zod issue path. */
function describe(path: PropertyKey[], d: EventDetails): string {
  const [head, index, field] = path;
  if (head === 'sessions' && typeof index === 'number') return `Session “${d.sessions[index]?.title || index + 1}”${field ? ` · ${String(field)}` : ''}`;
  if (head === 'locations' && typeof index === 'number') return `Place “${d.locations[index]?.name || index + 1}”${field ? ` · ${String(field)}` : ''}`;
  return path.map(String).join(' · ') || 'Event';
}

function Section({ icon, title, action, children }: { icon: ReactNode; title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="card space-y-4 p-5">
      <div className="flex items-center gap-2">
        <span className="text-slate-400">{icon}</span>
        <h2 className="flex-1 font-semibold text-slate-900">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Field({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <label className={cx('block', className)}>
      <span className="label">{label}</span>
      {children}
    </label>
  );
}

function AddButton({ onClick, disabled, children }: { onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <Button variant="secondary" size="sm" icon={<Plus className="size-3.5" />} onClick={onClick} disabled={disabled}>
      {children}
    </Button>
  );
}

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} aria-label={label} title={label} className="mt-5 rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600">
      <Trash2 className="size-4" />
    </button>
  );
}
