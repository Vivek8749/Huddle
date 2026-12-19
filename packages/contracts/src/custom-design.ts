/**
 * Page headers designed in Canva or Figma.
 *
 * Organizers start from the Huddle layout and keep its markers: words in curly brackets such as
 * {title}. On import the markers are found, taken out of the artwork, and replaced by live event
 * details, so an update still reaches a page that was designed elsewhere.
 * scripts/build-templates.mjs generates the Canva and Figma starters from design-layout.json.
 */
import { z } from 'zod';
import layout from './design-layout.json' with { type: 'json' };

export const DESIGN_SLOTS = ['title', 'date', 'venue', 'register', 'host', 'tagline'] as const;
export type DesignSlot = (typeof DESIGN_SLOTS)[number];
/** Without these, guests could miss something they rely on. */
export const REQUIRED_SLOTS = ['title', 'date', 'venue', 'register'] as const satisfies readonly DesignSlot[];

export const DESIGN_COLOURS = ['page', 'card', 'text', 'accent'] as const;
export type DesignColour = (typeof DESIGN_COLOURS)[number];

export const DESIGN_SOURCES = ['canva', 'figma'] as const;
export type DesignSource = (typeof DESIGN_SOURCES)[number];

const HexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a colour like #f59e0b');
const fraction = z.number().min(0).max(1);

/** Where a live detail goes. Positions are fractions of the header, sizes fractions of its width. */
export const SlotSchema = z.object({
  x: fraction,
  y: fraction,
  w: z.number().min(0.02).max(1),
  h: z.number().min(0.01).max(1),
  size: z.number().min(0.005).max(0.4),
  color: HexColor,
  align: z.enum(['left', 'center', 'right']),
  font: z.enum(['poster', 'serif', 'sans']),
  weight: z.number().int().min(100).max(900),
  caps: z.boolean(),
});
export type Slot = z.infer<typeof SlotSchema>;

export const CustomDesignSchema = z.object({
  /** Off keeps the design while the page uses a built-in theme. */
  on: z.boolean(),
  source: z.enum(DESIGN_SOURCES),
  /** The header artwork, without the markers. */
  artMediaId: z.string().min(1).max(64),
  slots: z.object({
    title: SlotSchema,
    date: SlotSchema,
    venue: SlotSchema,
    register: SlotSchema,
    host: SlotSchema.optional(),
    tagline: SlotSchema.optional(),
  }),
  colors: z.object({ page: HexColor, card: HexColor, text: HexColor, accent: HexColor }),
});
export type CustomDesign = z.infer<typeof CustomDesignSchema>;

interface LayoutSlot {
  x: number;
  y: number;
  w: number;
  h: number;
  size: number;
  font: string;
  weight: number;
  color: string;
}

/** The canvas organizers design on, in pixels. The colour strip under the header isn't part of the page. */
export const DESIGN_LAYOUT = layout as {
  width: number;
  height: number;
  headerHeight: number;
  slots: Record<DesignSlot, LayoutSlot>;
  colors: Record<DesignColour, { label: string; value: string }>;
};
