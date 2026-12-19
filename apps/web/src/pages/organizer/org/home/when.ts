const fromKey = (value: string) => {
  const [y = 1970, m = 1, d = 1] = value.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
};

/** Whole days from today to an event's first day. Negative once it has passed. */
export function daysUntil(startsAt: string, today = new Date()): number {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((fromKey(startsAt).getTime() - start.getTime()) / 86_400_000);
}

export function countdown(startsAt: string): string {
  const days = daysUntil(startsAt);
  if (days < 0) return 'Happening now';
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  return days < 14 ? `In ${days} days` : `In ${Math.round(days / 7)} weeks`;
}

export const monthOf = (value: string) => fromKey(value).toLocaleDateString('en', { month: 'short' });
export const dayOf = (value: string) => fromKey(value).getDate();
