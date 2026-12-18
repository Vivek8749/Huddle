/** Public paths. Events live under their organization's portal, like jobs on a careers site. */
export const orgPath = (orgSlug: string) => `/${orgSlug}`;

export const eventPath = (slug: string, orgSlug?: string | null) => (orgSlug ? `/${orgSlug}/${slug}` : `/e/${slug}`);

export const absolute = (path: string) => `${window.location.origin}${path}`;

/** "campus-club" from "Campus Club!" (what we suggest as a portal address). */
export function slugify(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
}
