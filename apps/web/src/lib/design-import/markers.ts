import { DESIGN_COLOURS, DESIGN_SLOTS } from '@huddle/contracts';
import type { Mark } from './types';

const NAMES = [...DESIGN_SLOTS, ...DESIGN_COLOURS];
const MARKER = new RegExp(`\\{\\s*(${NAMES.join('|')})\\s*\\}`, 'gi');

export interface MarkerMatch {
  name: Mark['name'];
  start: number;
  end: number;
  caps: boolean;
}

/** Markers in a piece of text. The first of each name wins. */
export function findMarkers(text: string): MarkerMatch[] {
  const found = new Map<string, MarkerMatch>();
  for (const m of text.matchAll(MARKER)) {
    const name = m[1]!.toLowerCase() as Mark['name'];
    if (!found.has(name)) {
      found.set(name, { name, start: m.index, end: m.index + m[0].length, caps: m[1] === m[1]!.toUpperCase() });
    }
  }
  return [...found.values()];
}
