import type { DesignColour, DesignSlot, DesignSource, Slot } from '@huddle/contracts';

/** A marker found in a design, in layout pixels (the canvas is always 1600 wide here). */
export interface Mark {
  name: DesignSlot | DesignColour;
  left: number;
  right: number;
  top: number;
  bottom: number;
  size: number;
  color: string | null;
  fontName: string;
  weight?: number;
  caps: boolean;
  /** The text box itself, when the file says how big it is. */
  box?: { x: number; y: number; w: number; h: number; align: Slot['align'] };
}

/** One canvas of a design file: its artwork without the markers, and where the markers were. */
export interface ReadDesign {
  canvas: HTMLCanvasElement;
  marks: Mark[];
  notes: string[];
}

export interface DetectedDesign {
  source: DesignSource;
  /** The header artwork, ready to upload. */
  art: File;
  artUrl: string;
  slots: Partial<Record<DesignSlot, Slot>>;
  colors: Record<DesignColour, string>;
  foundColors: DesignColour[];
  missing: DesignSlot[];
  notes: string[];
}

/** A problem to show the organizer as it is. */
export class DesignError extends Error {}
