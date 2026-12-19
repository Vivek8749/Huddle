import { ErrorNote, Spinner } from '../../../components/ui';
import { api } from '../../../lib/api';
import { useLoad } from '../../../lib/hooks';
import { useOrg } from '../org/context';

export function DraftHistory({ eventId, updatedAt }: { eventId: string; updatedAt: string }) {
  const { orgView } = useOrg();
  const { data, error, loading, reload } = useLoad(() => api.history(eventId), [eventId, updatedAt]);
  if (loading) return <Spinner />;
  if (error) return <ErrorNote error={error} onRetry={() => void reload()} />;
  return (
    <div className="studio-page mx-auto max-w-3xl space-y-4">
      <h2 className="text-lg font-semibold">Change history</h2>
      <p className="text-sm text-slate-600">Saved edits to event details, including changes waiting to be published.</p>
      {!data?.length && <p>No changes recorded yet.</p>}
      {data?.map(entry => (
        <article key={entry.at} className="card space-y-3 p-5 text-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <strong>{entry.source === 'assistant' ? 'AI assistant' : entry.source === 'discard' ? 'Draft reset' : 'Manual edit'}
              {' · '}{entry.actor === orgView.userId ? 'You' : orgView.members.find(m => m.userId === entry.actor)?.email || 'Teammate'}
            </strong>
            <time className="text-xs text-slate-500">{new Date(entry.at).toLocaleString()}</time>
          </div>
          {entry.created && <p>Created “{entry.title}”</p>}
          {entry.changes.map((change, i) => (
            <div key={i} className="break-words">
              <p>{change.text}</p>
              {change.before !== change.after && !change.text.includes('→') && (
                <div className="mt-1 whitespace-pre-wrap">
                  {change.before && <p className="text-slate-500 line-through">{change.before}</p>}
                  {change.after && <p className="text-emerald-800">{change.after}</p>}
                </div>
              )}
            </div>
          ))}
        </article>
      ))}
    </div>
  );
}
