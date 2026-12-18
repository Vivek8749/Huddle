import { Link } from 'react-router';
import { Logo } from '../components/Logo';

export function NotFound({ message = 'This page doesn’t exist.' }: { message?: string }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
      <Logo />
      <p className="text-lg text-slate-600">{message}</p>
      <Link to="/" className="text-sm font-semibold text-cue-700 underline">
        Go to the home page
      </Link>
    </div>
  );
}
