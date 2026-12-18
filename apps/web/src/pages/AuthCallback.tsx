import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { ErrorNote, Spinner } from '../components/ui';
import { completeSignIn } from '../lib/auth';

export function AuthCallback() {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    completeSignIn(window.location.search)
      .then((to) => navigate(to, { replace: true }))
      .catch((err: Error) => setError(err.message));
  }, [navigate]);
  return (
    <div className="mx-auto max-w-md p-8">
      {error ? <ErrorNote error={error} /> : <Spinner label="Signing you in…" />}
    </div>
  );
}
