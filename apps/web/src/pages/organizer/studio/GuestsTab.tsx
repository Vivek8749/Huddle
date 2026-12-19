import { NEEDS, type Need } from '@huddle/contracts';
import { Accessibility, Users } from 'lucide-react';
import { Badge, EmptyState, ErrorNote, Spinner } from '../../../components/ui';
import { api } from '../../../lib/api';
import { timeAgo, useInterval, useLoad } from '../../../lib/hooks';

export function GuestsTab({ eventId }: { eventId: string }) {
  const { data, error, loading, reload } = useLoad(() => api.registrations(eventId), [eventId]);
  useInterval(() => void reload(true), 15_000);

  if (loading) return <Spinner />;
  if (error) return <div className="p-6"><ErrorNote error={error} onRetry={() => void reload()} /></div>;
  const regs = data ?? [];
  const guests = regs.reduce((n, r) => n + r.partySize, 0);
  const needs = new Map<Need, number>();
  for (const r of regs) for (const n of r.needs) needs.set(n, (needs.get(n) ?? 0) + 1);

  return (
    <div className="studio-page space-y-6">
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Registrations" value={regs.length} />
        <Stat label="Guests incl. party" value={guests} />
        <Stat label="Asked for access support" value={regs.filter((r) => r.needs.length).length} />
      </div>
      {needs.size > 0 && (
        <div className="flex flex-wrap gap-2">
          {[...needs].map(([need, n]) => (
            <Badge key={need} tone="blue">
              <Accessibility className="size-3" /> {NEEDS[need]} · {n}
            </Badge>
          ))}
        </div>
      )}
      {regs.length === 0 ? (
        <EmptyState icon={<Users className="size-6" />} title="No registrations yet">
          Share the guest link or send e-invitations. Registrations appear here live.
        </EmptyState>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Party</th>
                <th className="px-4 py-3">Needs</th>
                <th className="px-4 py-3">Registered</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {[...regs].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-medium">{r.name}</td>
                  <td className="px-4 py-3 text-slate-600">{r.email}</td>
                  <td className="px-4 py-3">{r.partySize}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {r.needs.map((n) => (
                        <Badge key={n} tone="blue">{NEEDS[n]}</Badge>
                      ))}
                      {r.note && <span className="text-xs text-slate-500">“{r.note}”</span>}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-500">{timeAgo(r.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="card p-4">
      <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">{label}</p>
      <p className="mt-1 text-3xl font-bold">{value}</p>
    </div>
  );
}
