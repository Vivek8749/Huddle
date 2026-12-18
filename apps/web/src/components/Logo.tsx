import { Link } from 'react-router';

/** Huddle wordmark. */
export function Logo({ to = '/', light = false }: { to?: string; light?: boolean }) {
  return (
    <Link to={to} className="inline-flex items-center gap-2" aria-label="Huddle home">
      <span aria-hidden="true" className="relative flex size-7 items-center justify-center rounded-lg bg-slate-900 ring-1 ring-white/10">
        <span className="font-display text-sm font-black text-cue-500">H</span>
      </span>
      <span className={`font-display text-xl font-bold tracking-tight ${light ? 'text-white' : 'text-slate-900'}`}>
        <span className="text-cue-500">H</span>uddle
      </span>
    </Link>
  );
}
