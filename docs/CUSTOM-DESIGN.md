# Custom designs from Canva and Figma

Organizers can design their page header in Canva or Figma and import it under **Page design → Theme → Custom design**. Huddle accepts only designs built on its own layout.

## The layout

The canvas is 1600 × 1100. The top 900 pixels are the page header. The strip below it holds four colour swatches and isn't shown to guests.

| Marker | Where | Needed |
|---|---|---|
| `{title}` `{date}` `{venue}` `{register}` | Header | Yes |
| `{host}` `{tagline}` | Header | No |
| `{page}` `{card}` `{text}` `{accent}` | One on each colour swatch | No. A missing swatch uses Huddle's colour |

Everything else can change: colours, photos, shapes, and the position and size of each marker. Writing a marker in capitals, such as `{TITLE}`, shows that detail in capitals.

On import, the browser finds the markers, removes them from the artwork and puts live event details in their place. A venue change published in Huddle therefore shows up on an imported design too. A file with the wrong shape, or without a required marker, is turned down with a message that says what to fix.

Live text uses the closest Huddle font (Anton, Fraunces or DM Sans), because a design's own fonts don't come with the file. Text that isn't a marker stays part of the artwork and keeps its look. On phones, the artwork sits above the event details.

## Files

| File | Accepted |
|---|---|
| PDF from Canva or Figma | Yes. In Canva, leave "Flatten PDF" off |
| SVG from Figma or the Huddle plugin | Yes |
| `.fig` | No. Only Figma can open it, so export the frame as SVG or PDF |
| PNG, JPG | No. Pictures have no markers to read |

## Open the layout directly in Canva or Figma

Out of the box, **Open in Canva** and **Open in Figma** download a starter file and open the tool. To open the layout itself instead, publish it once from your team's account:

**Canva**

1. Upload `apps/web/public/templates/huddle-canva.pptx` to Canva and open it. Check that the markers are still text and the fonts look right.
2. Choose Share, then Template link, and copy the link.

**Figma**

1. Drop `apps/web/public/templates/huddle-figma.svg` into a new design file, or add the layout with the plugin below.
2. Share the file so that anyone with the link can view it, and copy the link. To give people their own copy straight away, try replacing everything after the file key with `/duplicate`.

Add the links to `apps/web/.env`, then restart the dev server or rebuild the web app:

```bash
VITE_CANVA_TEMPLATE_URL=https://www.canva.com/design/...
VITE_FIGMA_TEMPLATE_URL=https://www.figma.com/design/...
```

Links to any other site are ignored.

## Figma plugin

The plugin adds the layout, checks the markers while you work, and saves a file that keeps your artwork's text exactly as drawn. It isn't published, so it runs only in the Figma desktop app:

1. Choose Plugins → Development → Import plugin from manifest.
2. Pick `integrations/figma-plugin/manifest.json`.
3. Run **Huddle page layout**, then **Add the layout**.
4. When the design is ready, choose **Save file for Huddle** and drop the file into Huddle.

## Change the layout

`packages/contracts/src/design-layout.json` defines the layout. After editing it, run `npm run build:templates` to rebuild the Canva file, the Figma file and `integrations/figma-plugin/code.js`. Then update any template links you published.

| Part | Where |
|---|---|
| Layout and saved design | `packages/contracts/src/custom-design.ts` |
| Reading PDF and SVG files | `apps/web/src/lib/design-import/` |
| Import dialog | `apps/web/src/pages/organizer/studio/custom-design/` |
| Guest header | `apps/web/src/components/site/CustomHeader.tsx` |

PDF files are read with [PDF.js](https://mozilla.github.io/pdf.js/). The Canva starter is written with [PptxGenJS](https://gitbrent.github.io/PptxGenJS/).
