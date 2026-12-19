/** How each design tool opens the Huddle layout and gives the finished design back. */
import type { DesignSource } from '@huddle/contracts';

export interface DesignTool {
  name: string;
  tagline: string;
  /** Opens the layout as a new design, when the team has published one. */
  templateUrl?: string;
  starter: { href: string; filename: string };
  /** Where to go with the starter file when there is no template link. */
  home: string;
  openSteps: string;
  exportSteps: string;
}

/** Only links to the tool itself, so a wrong setting can't send organizers elsewhere. */
function link(value: string | undefined, host: string): string | undefined {
  try {
    const url = new URL(value ?? '');
    return url.protocol === 'https:' && (url.hostname === host || url.hostname.endsWith(`.${host}`)) ? url.href : undefined;
  } catch {
    return undefined;
  }
}

export const TOOLS: Record<DesignSource, DesignTool> = {
  canva: {
    name: 'Canva',
    tagline: 'Easy drag and drop',
    templateUrl: link(import.meta.env.VITE_CANVA_TEMPLATE_URL, 'canva.com'),
    starter: { href: '/templates/huddle-canva.pptx', filename: 'huddle-layout-for-canva.pptx' },
    home: 'https://www.canva.com/',
    openSteps: 'The layout file is downloading. Drop it anywhere on Canva’s home page, then open it.',
    exportSteps: 'In Canva, choose Share, Download, PDF Standard. Leave “Flatten PDF” off.',
  },
  figma: {
    name: 'Figma',
    tagline: 'Full control for designers',
    templateUrl: link(import.meta.env.VITE_FIGMA_TEMPLATE_URL, 'figma.com'),
    starter: { href: '/templates/huddle-figma.svg', filename: 'huddle-layout-for-figma.svg' },
    home: 'https://www.figma.com/',
    openSteps: 'The layout file is downloading. Open a new design file in Figma and drop it onto the canvas.',
    exportSteps: 'In Figma, select the whole frame and export it as SVG. Turn on “Include id attribute” in the export options.',
  },
};
