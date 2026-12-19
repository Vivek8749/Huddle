# Page looks: templates today, Canva and custom later

An event page's **look** is separate from its **content**. Content (schedule, venues, gallery
blocks, alt texts) is the same whatever the look; the look decides how it is drawn. This keeps
the AI designer, the guest page and the studio independent of how many looks exist.

## Where the looks are defined

`fixtures/templates.json` is the one catalogue. Each entry has:

| Field | Used by |
|---|---|
| `id`, `name`, `description`, `bestFor` | Studio picker (`THEME_INFO` in `packages/contracts/src/site.ts`) |
| `aiHint` | The AI designer prompt (generated, never hand-written) |
| `keywords`, `priority` | The offline stub's choice (`AI_PROVIDER=stub`) |
| `kind` | Which renderer family draws it. Today always `builtin` |

The Python service reads the file directly (`huddle_ai/templates.py`): the allowed `theme` values,
the prompt and the stub all derive from it. `build-ai.sh` copies it into the Lambda bundle.
A test in `packages/contracts/test/templates.test.ts` fails if the TypeScript `THEMES` and
`THEME_INFO` drift from the file.

## Add a built-in template (e.g. a sixth one)

1. Add an entry to `fixtures/templates.json`.
2. Add the id to `THEMES` and an entry to `THEME_INFO` in `packages/contracts/src/site.ts`
   (the contracts test tells you if you forgot or mistyped).
3. Draw it in `apps/web/src/components/site/` (one new case in `SitePage`, and `themes.ts`).

No change in the AI service: the prompt, schema and stub pick it up.

## Canva and Figma: what exists, and how it fits

Canva and Figma are already supported as a **custom header**: `SiteDesign.custom`
(`packages/contracts/src/custom-design.ts`) holds a header imported from Canva or Figma, and it
replaces the template's header while it is on. The template (`theme` + `accent`) still decides
everything else, so the catalogue above keeps working unchanged.

The AI designer chooses a template; it does not touch `custom`. If the AI should later work with
imported headers (for example, pick an accent that matches the imported colours), that is a new
step in `skills/design.py::_tidy` plus a check in code, in the same style as `grounding.py`
does for venues.

A fully custom look (organizer's own fonts, colours and background as design tokens) would be a
new `kind` in the catalogue with its own renderer. Not built yet.
