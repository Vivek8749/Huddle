import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { THEME_INFO, THEMES } from '../src/index.js';

interface RegistryEntry {
  id: string;
  kind: string;
  name: string;
  description: string;
  bestFor: string;
}

// fixtures/templates.json is the single source of truth for page looks. The Python AI service
// reads it directly; this test keeps the TypeScript lists from drifting away from it.
const registry = JSON.parse(
  readFileSync(new URL('../../../fixtures/templates.json', import.meta.url), 'utf8'),
) as RegistryEntry[];

describe('template registry', () => {
  it('lists the same built-in templates, in the same order, as THEMES', () => {
    expect(registry.filter((t) => t.kind === 'builtin').map((t) => t.id)).toEqual([...THEMES]);
  });

  it('matches the names and descriptions shown in the studio', () => {
    for (const entry of registry.filter((t) => t.kind === 'builtin')) {
      expect(THEME_INFO[entry.id as keyof typeof THEME_INFO]).toEqual({
        name: entry.name,
        description: entry.description,
        bestFor: entry.bestFor,
      });
    }
  });
});
