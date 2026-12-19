import type { EventDetails, StaffInput } from '@huddle/contracts';
import { HardHat, Trash2, UserPlus } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Badge, Button, EmptyState, ErrorNote, Spinner, useToast } from '../../../components/ui';
import { api } from '../../../lib/api';
import { useLoad } from '../../../lib/hooks';

const ROLES = ['Stage crew', 'Entrance volunteer', 'Accessibility steward', 'Info desk', 'Security'];

export function CrewTab({ eventId, details, onChanged }: { eventId: string; details: EventDetails | null; onChanged: () => void }) {
  const toast = useToast();
  const { data, error, loading, reload } = useLoad(() => api.staff(eventId), [eventId]);
  const [form, setForm] = useState<StaffInput>({ name: '', role: '', email: '', locationIds: [] });
  const [busy, setBusy] = useState(false);
  const places = new Map(details?.locations.map((l) => [l.id, l.name]) ?? []);

  async function add(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.addStaff(eventId, form);
      setForm({ name: '', role: form.role, email: '', locationIds: form.locationIds });
      await reload(true);
      onChanged();
      toast('Crew member added', 'success');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function shareInbox(staffId: string) {
    if (!window.confirm('Create a private link to read and answer guest questions? This replaces the previous link for this volunteer.')) return;
    try {
      const { token } = await api.crewAccess(eventId, staffId);
      const url = `${window.location.origin}/crew/${eventId}/${staffId}#${token}`;
      try {
        await navigator.clipboard.writeText(url);
        toast('Private link copied. Share it only with this volunteer.', 'success');
      } catch {
        window.prompt('Copy this private link for the volunteer', url);
      }
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  async function remove(staffId: string) {
    await api.removeStaff(eventId, staffId);
    await reload(true);
    onChanged();
  }

  return (
    <div className="studio-page grid gap-8 xl:grid-cols-[380px_minmax(0,1fr)]">
      <form onSubmit={add} className="card h-fit space-y-4 p-5">
        <h2 className="flex items-center gap-2 font-semibold">
          <UserPlus className="size-4" /> Add crew or volunteer
        </h2>
        <p className="text-sm text-slate-500">When you publish a change, each role gets its own instructions by email and confirms with one tap.</p>
        <div>
          <label className="label" htmlFor="crew-name">Name</label>
          <input id="crew-name" required className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </div>
        <div>
          <label className="label" htmlFor="crew-role">Role</label>
          <input id="crew-role" required list="crew-roles" className="input" placeholder="e.g. Entrance volunteer" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} />
          <datalist id="crew-roles">
            {ROLES.map((r) => (
              <option key={r} value={r} />
            ))}
          </datalist>
        </div>
        <div>
          <label className="label" htmlFor="crew-email">Email</label>
          <input id="crew-email" required type="email" className="input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </div>
        {places.size > 0 && (
          <fieldset>
            <legend className="label">Posted at</legend>
            <div className="space-y-1.5">
              {[...places].map(([id, name]) => (
                <label key={id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-4 accent-amber-500"
                    checked={form.locationIds.includes(id)}
                    onChange={(e) =>
                      setForm({ ...form, locationIds: e.target.checked ? [...form.locationIds, id] : form.locationIds.filter((x) => x !== id) })
                    }
                  />
                  {name}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <Button type="submit" busy={busy} className="w-full">
          Add to crew
        </Button>
      </form>

      <div>
        {loading ? (
          <Spinner />
        ) : error ? (
          <ErrorNote error={error} onRetry={() => void reload()} />
        ) : !data?.length ? (
          <EmptyState icon={<HardHat className="size-6" />} title="No crew yet">
            Add the people who need instructions when plans change: stage crew, entrance volunteers, stewards.
          </EmptyState>
        ) : (
          <ul className="card divide-y divide-slate-100">
            {data.map((m) => (
              <li key={m.id} className="flex items-center gap-4 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {m.name} <span className="text-sm font-normal text-slate-500">· {m.email}</span>
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    <Badge tone="amber">{m.role}</Badge>
                    {m.locationIds.map((id) => (
                      <Badge key={id}>{places.get(id) ?? id}</Badge>
                    ))}
                  </div>
                </div>
                <Button variant="ghost" size="sm" onClick={() => void shareInbox(m.id)}>Copy inbox link</Button>
                <Button variant="ghost" size="sm" aria-label={`Remove ${m.name}`} icon={<Trash2 className="size-4" />} onClick={() => void remove(m.id)} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
