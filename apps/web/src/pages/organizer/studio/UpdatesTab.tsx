import type { UpdateStats } from '@huddle/contracts';
import { BellRing, CheckCircle2, Clock, XCircle } from 'lucide-react';
import { Badge, EmptyState, ErrorNote, Spinner } from '../../../components/ui';
import { api } from '../../../lib/api';
import { timeAgo, useInterval, useLoad, useNow } from '../../../lib/hooks';

/** Did the critical instructions land? Per update: guest confirmations and each crew member's status. */
export function UpdatesTab({ eventId }: { eventId: string }) {
  const { data, error, loading, reload } = useLoad(() => api.updates(eventId), [eventId]);
  useInterval(() => void reload(true), 8_000);
  const now = useNow();

  if (loading) return <Spinner />;
  if (error) return <div className="p-6"><ErrorNote error={error} onRetry={() => void reload()} /></div>;
  if (!data?.length) {
    return (
      <div className="p-8">
        <EmptyState icon={<BellRing className="size-6" />} title="No updates sent yet">
          After you publish a change, this shows who received the notice and who confirmed it, refreshing live.
        </EmptyState>
      </div>
    );
  }
  return (
    <div className="studio-page space-y-6">
      {data.map((u) => (
        <UpdateCard key={u.version} update={u} now={now} />
      ))}
    </div>
  );
}

function UpdateCard({ update: u, now }: { update: UpdateStats; now: number }) {
  const staffAcked = u.staff.filter((s) => s.ackAt).length;
  const guestPct = u.guests.sent ? Math.round((u.guests.acknowledged / u.guests.sent) * 100) : 0;
  return (
    <article className="card overflow-hidden">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div>
          <div className="flex items-center gap-2">
            <Badge>v{u.version}</Badge>
            {u.brief?.critical && <Badge tone="amber">Critical</Badge>}
            {!u.notify && <Badge>Published silently</Badge>}
            <span className="text-xs text-slate-500">{timeAgo(u.publishedAt, now)}</span>
          </div>
          <h3 className="mt-2 font-semibold">{u.brief?.headline ?? u.changes[0]?.text}</h3>
          <ul className="mt-1 text-sm text-slate-600">
            {u.changes.map((c, i) => (
              <li key={i}>• {c.text}</li>
            ))}
          </ul>
        </div>
      </header>
      {u.notify && (
        <div className="grid gap-6 p-5 md:grid-cols-2">
          <section>
            <p className="label">Guests</p>
            <p className="text-2xl font-bold">
              {u.guests.acknowledged}
              <span className="text-base font-medium text-slate-500"> / {u.guests.sent} confirmed</span>
            </p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={guestPct} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${guestPct}%` }} />
            </div>
            {u.guests.failed > 0 && <p className="mt-2 text-xs text-rose-700">{u.guests.failed} email(s) could not be delivered.</p>}
          </section>
          <section>
            <p className="label">
              Crew · {staffAcked}/{u.staff.length} confirmed
            </p>
            {u.staff.length === 0 ? (
              <p className="text-sm text-slate-500">No crew on this event.</p>
            ) : (
              <ul className="space-y-1.5">
                {u.staff.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-2 text-sm">
                    <span>
                      <span className="font-medium">{s.name}</span> <span className="text-slate-500">· {s.role}</span>
                    </span>
                    {s.ackAt ? (
                      <Badge tone="green">
                        <CheckCircle2 className="size-3" /> Confirmed {timeAgo(s.ackAt, now)}
                      </Badge>
                    ) : s.status === 'failed' ? (
                      <Badge tone="red">
                        <XCircle className="size-3" /> Not delivered
                      </Badge>
                    ) : s.status === 'pending' ? (
                      <Badge>Not notified</Badge>
                    ) : (
                      <Badge tone="amber">
                        <Clock className="size-3" /> Waiting
                      </Badge>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </article>
  );
}
