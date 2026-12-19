/** Reads a design exported as PDF, from Canva or Figma. */
import { DESIGN_LAYOUT } from '@huddle/contracts';
import type { PDFPageProxy } from 'pdfjs-dist';
import { findMarkers } from './markers';
import { DesignError, type Mark, type ReadDesign } from './types';

const MAX_PAGES = 10;
/** Artwork is drawn larger than the layout so it stays sharp on wide screens. */
const ART_SCALE = 1.28;

async function loadPdf() {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  return pdfjs;
}

export async function readPdf(data: ArrayBuffer): Promise<ReadDesign[]> {
  const pdfjs = await loadPdf();
  // The extra properties include each font's real name, which says whether it is bold.
  const task = pdfjs.getDocument({ data, fontExtraProperties: true });
  try {
    const doc = await task.promise.catch((error: Error) => {
      throw new DesignError(
        error.name === 'PasswordException' ? 'This PDF has a password. Export it again without one.' : 'This PDF can’t be opened. Export it again and retry.',
      );
    });
    const pages: ReadDesign[] = [];
    for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGES); n++) {
      const page = await doc.getPage(n);
      pages.push(await readPage(page, pdfjs));
      // One page of the file is the layout. Stop at the first that has its title.
      if (pages.at(-1)!.marks.some((m) => m.name === 'title')) return [pages.at(-1)!];
    }
    return pages.slice(0, 1);
  } finally {
    await task.destroy();
  }
}

async function readPage(page: PDFPageProxy, pdfjs: typeof import('pdfjs-dist')): Promise<ReadDesign> {
  const scale = DESIGN_LAYOUT.width / page.getViewport({ scale: 1 }).width;
  const viewport = page.getViewport({ scale });
  const { skip, colors } = await markerOperations(page, pdfjs);

  const canvas = document.createElement('canvas');
  const drawn = page.getViewport({ scale: scale * ART_SCALE });
  canvas.width = Math.round(drawn.width);
  canvas.height = Math.round(drawn.height);
  await page.render({ canvas, viewport: drawn, operationsFilter: (index) => !skip.has(index) }).promise;

  // Positions come from the text layer, which knows where each run of letters starts and ends.
  const content = await page.getTextContent();
  const runs = content.items.flatMap((item) => ('str' in item && item.str ? [item] : []));
  const text = runs.map((r) => r.str).join('');
  const starts: number[] = [];
  runs.reduce((at, r) => (starts.push(at), at + r.str.length), 0);
  const runAt = (index: number) => starts.findLastIndex((s) => s <= index);

  const marks = findMarkers(text).map((m): Mark => {
    const [first, last] = [runAt(m.start), runAt(m.end - 1)];
    const edge = (i: number, offset: number) => {
      const run = runs[i]!;
      const [, , , , x, y] = pdfjs.Util.transform(viewport.transform, run.transform) as number[];
      return { x: x! + (run.width * scale * offset) / run.str.length, y: y! };
    };
    const from = edge(first, m.start - starts[first]!);
    const to = edge(last, m.end - starts[last]!);
    const run = runs[first]!;
    const size = Math.hypot(run.transform[2], run.transform[3]) * scale;
    const font = page.commonObjs.has(run.fontName) ? (page.commonObjs.get(run.fontName) as { name?: string }) : null;
    return {
      name: m.name,
      left: from.x,
      right: to.x,
      top: from.y - size * 0.95,
      bottom: from.y + size * 0.25,
      size,
      color: colors.get(m.name) ?? null,
      fontName: `${font?.name ?? ''} ${content.styles[run.fontName]?.fontFamily ?? ''}`,
      caps: m.caps,
    };
  });
  return { canvas, marks, notes: [] };
}

/** Finds the drawing steps that paint the markers, so the artwork can be drawn without them. */
async function markerOperations(page: PDFPageProxy, { OPS }: typeof import('pdfjs-dist')) {
  const { fnArray, argsArray } = await page.getOperatorList();
  let color: string | null = '#000000';
  const saved: Array<string | null> = [];
  let text = '';
  const letters: Array<{ op: number; color: string | null }> = [];
  fnArray.forEach((fn, op) => {
    if (fn === OPS.save) saved.push(color);
    else if (fn === OPS.restore) color = saved.pop() ?? color;
    else if (fn === OPS.setFillRGBColor) color = typeof argsArray[op]?.[0] === 'string' ? argsArray[op][0] : null;
    else if (fn === OPS.setFillColorN) color = null;
    else if (fn === OPS.showText) {
      for (const glyph of argsArray[op]![0] as Array<number | { unicode: string }>) {
        if (typeof glyph === 'number') continue;
        for (const letter of glyph.unicode) {
          text += letter;
          letters.push({ op, color });
        }
      }
    }
  });
  const skip = new Set<number>();
  const colors = new Map<Mark['name'], string>();
  for (const m of findMarkers(text)) {
    for (const letter of letters.slice(m.start, m.end)) skip.add(letter.op);
    const fill = letters[m.start]?.color;
    if (fill && /^#[0-9a-f]{6}$/i.test(fill)) colors.set(m.name, fill);
  }
  return { skip, colors };
}
