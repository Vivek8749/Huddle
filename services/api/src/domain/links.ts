import type { EventRecord } from '@huddle/contracts';

/** Public path of an event: /<organization>/<event>, like a job posting on a company's careers site. */
export function eventPath(record: Pick<EventRecord, 'slug' | 'orgSlug'>): string {
  return record.orgSlug ? `/${record.orgSlug}/${record.slug}` : `/e/${record.slug}`;
}

export function orgPath(orgSlug: string): string {
  return `/${orgSlug}`;
}
