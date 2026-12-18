import { randomBytes, randomUUID } from 'node:crypto';

export const newId = (): string => randomUUID();

/** Unguessable token for acknowledgement links. */
export const newToken = (): string => randomBytes(18).toString('base64url');

/** "Frostlight Festival 2026" → "frostlight-festival-2026-k3f9" (suffix keeps links unique and unguessable-ish). */
export function makeSlug(title: string): string {
  const base = title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '');
  const suffix = randomBytes(3).toString('hex').slice(0, 4);
  return `${base || 'event'}-${suffix}`;
}

export function makeNamedSlug(title: string, suffix = ''): string {
  const base = title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/g, '') || 'event';
  return `${base}${suffix}`;
}

const JOIN_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I lookalikes

/** Code teammates type to join an organization, e.g. "K7QM2XPA". */
export function newJoinCode(): string {
  return Array.from(randomBytes(8), (b) => JOIN_ALPHABET[b % JOIN_ALPHABET.length]).join('');
}
