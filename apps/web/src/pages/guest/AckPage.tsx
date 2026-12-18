import { CheckCircle2, HardHat, Megaphone } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { Logo } from '../../components/Logo';
import { Button, ErrorNote, Spinner } from '../../components/ui';
import { api } from '../../lib/api';
import { useLoad } from '../../lib/hooks';

/** Opened from the "Got it" link in an update email: shows the notice and records the confirmation. */
export function AckPage() {
  const { token = '' } = useParams();
  const { data, setData, error, loading } = useLoad(() => api.ack(token), [token]);
  const [busy, setBusy] = useState(false);
  const [ackError, setAckError] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    setAckError(null);
    try {
      setData(await api.acknowledge(token));
    } catch (err) {
      setAckError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-10">
      <div className="mx-auto max-w-lg">
        <div className="mb-6 flex justify-center">
          <Logo />
        </div>
        {loading ? (
          <Spinner />
        ) : error || !data ? (
          <ErrorNote error="This link is invalid or has expired." />
        ) : (
          <div className="card space-y-4 p-6">
            <p className="flex items-center gap-2 text-xs font-bold tracking-wider text-cue-700 uppercase">
              {data.recipientType === 'staff' ? <HardHat className="size-4" /> : <Megaphone className="size-4" />}
              {data.eventTitle}
            </p>
            <h1 className="text-xl font-semibold">{data.headline}</h1>
            <p className="whitespace-pre-line text-slate-700">{data.message}</p>
            {data.acknowledged ? (
              <p className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 font-semibold text-emerald-800">
                <CheckCircle2 className="size-5" /> Thanks {data.name.split(' ')[0]}, the organizer can see you’ve got it.
              </p>
            ) : (
              <Button variant="cue" size="lg" busy={busy} className="w-full" onClick={() => void confirm()}>
                {data.recipientType === 'staff' ? 'Confirm I’ve got this' : 'Got it'}
              </Button>
            )}
            {ackError && <ErrorNote error={ackError} />}
            <Link to={data.eventPath} className="block text-center text-sm font-semibold text-slate-700 underline">
              Open the live event page
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
