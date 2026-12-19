/** Checks a design against the Huddle layout and turns its markers into places for live details. */
import {
  DESIGN_COLOURS,
  DESIGN_LAYOUT,
  DESIGN_SLOTS,
  type DesignColour,
  type DesignSlot,
  type DesignSource,
  REQUIRED_SLOTS,
  type Slot,
} from '@huddle/contracts';
import { contrast, mix, toHex } from '../colour';
import { DesignError, type DetectedDesign, type Mark, type ReadDesign } from './types';

const { width: W, height: H, headerHeight: HEADER } = DESIGN_LAYOUT;
const MARGIN = 60;
const GAP = 14;
const READABLE = 4.5;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const isSlot = (m: Mark): m is Mark & { name: DesignSlot } => (DESIGN_SLOTS as readonly string[]).includes(m.name);

export async function analyse(design: ReadDesign, source: DesignSource): Promise<DetectedDesign> {
  const { canvas, marks } = design;
  const notes = [...design.notes];
  const height = (canvas.height / canvas.width) * W;
  const inHeader = marks.filter(isSlot).filter((m) => (m.top + m.bottom) / 2 < HEADER);
  if (!inHeader.length) {
    throw new DesignError(
      'This isn’t built on the Huddle layout. None of its markers, such as {title} and {date}, were found. If you kept them, export again without flattening the text.',
    );
  }
  if (Math.abs(height - H) > H * 0.03) {
    throw new DesignError(`The canvas has a different shape. Huddle’s layout is ${W} × ${H}, and this one is ${W} × ${Math.round(height)}.`);
  }

  const slots: DetectedDesign['slots'] = {};
  for (const m of inHeader) slots[m.name] = toSlot(m, inHeader);

  const colors = Object.fromEntries(DESIGN_COLOURS.map((c) => [c, DESIGN_LAYOUT.colors[c].value])) as Record<DesignColour, string>;
  const foundColors: DesignColour[] = [];
  for (const m of marks) {
    if (isSlot(m)) continue;
    const name = m.name as DesignColour;
    colors[name] = sample(canvas, (m.left + m.right) / 2, (m.top + m.bottom) / 2, 6);
    foundColors.push(name);
  }
  if (contrast(colors.text, colors.page) < READABLE) {
    colors.text = contrast('#1c1917', colors.page) >= READABLE ? '#1c1917' : '#ffffff';
    notes.push('The text colour was hard to read on your page background, so it was changed.');
  }
  if (contrast(colors.text, colors.card) < READABLE) {
    colors.card = mix(colors.page, colors.text, 0.06);
    notes.push('The card colour made text hard to read, so it was changed to match the page.');
  }
  const faint = inHeader.filter((m) => m.name !== 'register' && contrast(slots[m.name]!.color, sample(canvas, m.right + 4, (m.top + m.bottom) / 2, 10)) < 3);
  if (faint.length) notes.push(`${faint.map((m) => `{${m.name}}`).join(', ')} may be hard to read over the artwork behind it.`);

  const art = await header(canvas);
  return {
    source,
    art,
    artUrl: URL.createObjectURL(art),
    slots,
    colors,
    foundColors,
    missing: REQUIRED_SLOTS.filter((s) => !slots[s]),
    notes,
  };
}

function toSlot(m: Mark & { name: DesignSlot }, all: Array<Mark & { name: DesignSlot }>): Slot {
  const usual = DESIGN_LAYOUT.slots[m.name];
  let { x, w, align } = m.box ?? { x: m.left, w: usual.w, align: 'left' as Slot['align'] };
  const y = m.box?.y ?? m.top;
  if (!m.box) {
    const centre = (m.left + m.right) / 2;
    // A marker is shorter than the real text, so work out which way the text should grow.
    if (Math.abs(centre - W / 2) < W * 0.02) {
      align = 'center';
      w = Math.max(usual.w, W * 0.7);
      x = centre - w / 2;
    } else if (m.right > W * 0.9 && m.left > W / 2) {
      align = 'right';
      x = m.right - w;
    }
    if (align === 'left') w = Math.min(w, W - MARGIN - x);
  }
  w = Math.max(w, m.right - m.left);

  // Text may run down to the next detail below it.
  const below = all.filter((o) => o !== m && o.top > m.top + m.size * 0.5 && o.left < x + w && o.right > x).map((o) => o.box?.y ?? o.top);
  const room = Math.min(HEADER - MARGIN / 2, ...below.map((top) => top - GAP)) - y;
  const h = Math.max(m.box ? Math.min(m.box.h, room) : Math.min(room, usual.h * (m.size / usual.size) * 1.15), m.size * 1.15);

  return {
    x: clamp(x / W, 0, 0.98),
    y: clamp(y / HEADER, 0, 0.99),
    w: clamp(w / W, 0.02, 1 - clamp(x / W, 0, 0.98)),
    h: clamp(h / HEADER, 0.01, 1),
    size: clamp(m.size / W, 0.005, 0.4),
    color: m.color ?? usual.color,
    align,
    ...typeface(m),
    caps: m.caps,
  };
}

/** The nearest of Huddle's own fonts, since the design's font can't travel with the live text. */
function typeface(m: Mark): Pick<Slot, 'font' | 'weight'> {
  const name = m.fontName.toLowerCase();
  if (!name.trim()) {
    const usual = DESIGN_LAYOUT.slots[m.name as DesignSlot];
    return { font: usual.font === 'Anton' ? 'poster' : 'sans', weight: usual.weight };
  }
  if (/anton|impact|bebas|oswald|league|condensed|archivo black|poster/.test(name)) return { font: 'poster', weight: 400 };
  const weight = m.weight ?? (/black|heavy/.test(name) ? 900 : /extra ?bold|ultra/.test(name) ? 800 : /semi|demi/.test(name) ? 600 : /bold/.test(name) ? 700 : /medium/.test(name) ? 500 : /light|thin/.test(name) ? 300 : 400);
  const serif = /playfair|garamond|georgia|times|baskerville|lora|merriweather|fraunces|cormorant|didot|bodoni/.test(name) || (/serif/.test(name) && !/sans/.test(name));
  return { font: serif ? 'serif' : 'sans', weight: clamp(Math.round(weight / 100) * 100, 100, 900) };
}

/** Average colour around a point, in layout pixels. */
function sample(canvas: HTMLCanvasElement, x: number, y: number, radius: number): string {
  const scale = canvas.width / W;
  const side = Math.max(1, Math.round(radius * 2 * scale));
  const left = clamp(Math.round((x - radius) * scale), 0, canvas.width - side);
  const top = clamp(Math.round((y - radius) * scale), 0, canvas.height - side);
  const { data } = canvas.getContext('2d')!.getImageData(left, top, side, side);
  const sum = [0, 0, 0];
  for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) sum[c]! += data[i + c]!;
  return toHex(...(sum.map((v) => v / (data.length / 4)) as [number, number, number]));
}

/** The header alone, without the colour strip below it. */
async function header(canvas: HTMLCanvasElement): Promise<File> {
  const cropped = document.createElement('canvas');
  cropped.width = canvas.width;
  cropped.height = Math.round((canvas.width * HEADER) / W);
  cropped.getContext('2d')!.drawImage(canvas, 0, 0);
  const blob = await new Promise<Blob | null>((resolve) => cropped.toBlob(resolve, 'image/png'));
  if (!blob) throw new DesignError('The artwork could not be prepared. Try again.');
  return new File([blob], 'header-design.png', { type: 'image/png' });
}
