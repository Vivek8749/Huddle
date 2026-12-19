/** Reads a Canva or Figma export and finds the Huddle layout in it. Everything happens in the browser. */
import type { DesignSource } from '@huddle/contracts';
import { analyse } from './analyse';
import { DesignError, type DetectedDesign } from './types';

export { DesignError, type DetectedDesign } from './types';
export const DESIGN_FILES = '.pdf,.svg,application/pdf,image/svg+xml';
const MAX_BYTES = 40 * 1024 * 1024;

export async function importDesign(file: File, source: DesignSource): Promise<DetectedDesign> {
  if (file.size > MAX_BYTES) throw new DesignError('This file is over 40 MB. Use smaller photos in the design, then export it again.');
  const data = await file.arrayBuffer();
  const start = new TextDecoder().decode(data.slice(0, 1024)).trimStart();
  if (start.startsWith('%PDF')) {
    const { readPdf } = await import('./pdf');
    return analyse((await readPdf(data))[0]!, source);
  }
  if (/<svg[\s>]/i.test(start)) {
    const { readSvg } = await import('./svg');
    return analyse((await readSvg(new TextDecoder().decode(data)))[0]!, source);
  }
  throw new DesignError(wrongFile(file.name));
}

function wrongFile(name: string): string {
  const type = name.split('.').pop()?.toLowerCase();
  if (type === 'fig') return 'A .fig file can only be opened by Figma. In Figma, select the Huddle frame and export it as SVG or PDF.';
  if (type === 'pptx') return 'This is the starter file. Open it in Canva, design your page, then download it as PDF.';
  if (['png', 'jpg', 'jpeg', 'webp'].includes(type ?? ''))
    return 'A picture has no markers to read. Export the design as PDF (Canva) or SVG (Figma). To use the picture as it is, add it under Photos & video.';
  return 'Use a PDF from Canva, or an SVG or PDF from Figma.';
}
