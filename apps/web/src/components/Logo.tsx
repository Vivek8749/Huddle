import { Link } from 'react-router';

/** "ON Cue" wordmark with a cue light: the lamp a stage manager switches on to say "go". */
export function Logo({ to = '/', light = false }: { to?: string; light?: boolean }) {
  return (
    <Link to={to} className="inline-flex items-center gap-2" aria-label="ON Cue home">
      <span className="relative flex size-7 items-center justify-center rounded-lg bg-slate-900 ring-1 ring-white/10">
        <span className="size-3 rounded-full bg-cue-500 shadow-[0_0_12px_2px_rgba(245,158,11,0.7)]" />
      </span>
      <span className={`font-display text-xl font-bold tracking-tight ${light ? 'text-white' : 'text-slate-900'}`}>
        ON <span className="text-cue-500">Cue</span>
      </span>
    </Link>
  );
}
