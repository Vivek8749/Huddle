/** Reads a design exported as SVG from Figma. Layer names arrive as ids, so outlined text still works. */
import { DESIGN_LAYOUT, DESIGN_SLOTS } from '@huddle/contracts';
import { fromCss } from '../colour';
import { findMarkers } from './markers';
import { DesignError, type Mark, type ReadDesign } from './types';

const ART_SCALE = 1.28;

export async function readSvg(source: string): Promise<ReadDesign[]> {
  const parsed = new DOMParser().parseFromString(source, 'image/svg+xml');
  const root = parsed.documentElement;
  if (root.localName !== 'svg' || parsed.querySelector('parsererror')) {
    throw new DesignError('This SVG can’t be opened. Export it again and retry.');
  }
  clean(root);
  const size = viewSize(root);
  root.setAttribute('viewBox', root.getAttribute('viewBox') ?? `0 0 ${size.width} ${size.height}`);
  const height = (size.height / size.width) * DESIGN_LAYOUT.width;
  root.setAttribute('width', String(DESIGN_LAYOUT.width));
  root.setAttribute('height', String(height));

  const boxes = pluginBoxes(root);
  const marks = await measure(root, (svg) => {
    const found: Mark[] = [];
    for (const el of svg.querySelectorAll<SVGGraphicsElement>('[id], text')) {
      const label = el.localName === 'text' ? `${el.id} ${el.textContent}` : el.id;
      const [marker] = findMarkers(label);
      if (!marker || found.some((m) => m.name === marker.name) || el.closest('[data-marker]')) continue;
      el.setAttribute('data-marker', marker.name);
      const rect = el.getBoundingClientRect();
      const painted = el.matches('path, text') ? el : (el.querySelector('path, text') ?? el);
      const style = el.ownerDocument.defaultView!.getComputedStyle(painted);
      const isText = painted.localName === 'text';
      const zoom = (painted as SVGGraphicsElement).getScreenCTM?.()?.a ?? 1;
      found.push({
        name: marker.name,
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
        // Outlines have no font size. Curly brackets are about 1.2 times it.
        size: isText ? Number.parseFloat(style.fontSize) * zoom : rect.height / 1.2,
        color: fromCss(style.fill),
        fontName: isText ? style.fontFamily : '',
        weight: isText ? Number(style.fontWeight) || undefined : undefined,
        caps: marker.caps,
        ...boxes.get(marker.name),
      });
    }
    return found;
  });

  // `measure` worked on a copy, so take the same layers out of the original.
  for (const el of [...root.querySelectorAll('[id], text')]) {
    if (findMarkers(el.localName === 'text' ? `${el.id} ${el.textContent}` : el.id).length) el.remove();
  }
  const notes = root.querySelector('text')
    ? ['Some text may change font. In Figma’s export settings, turn on “Outline text” to keep it as drawn.']
    : [];
  return [{ canvas: await draw(root, height), marks, notes }];
}

/** Designs come from outside, so drop anything that could run or load from elsewhere. */
function clean(root: Element) {
  root.querySelectorAll('script, style, foreignObject, iframe, animate, set').forEach((el) => el.remove());
  for (const el of [root, ...root.querySelectorAll('*')]) {
    for (const { name, value } of [...el.attributes]) {
      const link = name === 'href' || name === 'xlink:href';
      const outside = /url\(\s*['"]?(?!#|data:)/i.test(value);
      if (outside || name.toLowerCase().startsWith('on') || (link && !/^(#|data:image\/(png|jpe?g|webp|gif);)/i.test(value.trim()))) el.removeAttribute(name);
    }
  }
}

function viewSize(root: Element) {
  const view = root.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number);
  const [width, height] = view?.length === 4 ? view.slice(2) : ['width', 'height'].map((a) => Number.parseFloat(root.getAttribute(a) ?? ''));
  if (!width || !height) throw new DesignError('This SVG has no size. Export the whole frame from Figma and retry.');
  return { width, height };
}

/** The Huddle plugin for Figma adds the exact text boxes, which an SVG can't carry by itself. */
function pluginBoxes(root: Element): Map<string, Partial<Mark>> {
  const boxes = new Map<string, Partial<Mark>>();
  const data = root.querySelector('metadata#huddle-layout')?.textContent;
  if (!data) return boxes;
  try {
    for (const m of JSON.parse(data) as Array<Record<string, unknown>>) {
      const [x, y, w, h, size] = [m.x, m.y, m.w, m.h, m.size].map(Number) as [number, number, number, number, number];
      if (![...DESIGN_SLOTS].some((s) => s === m.name) || ![x, y, w, h, size].every(Number.isFinite)) continue;
      boxes.set(m.name as string, {
        size,
        fontName: String(m.font ?? ''),
        weight: Number(m.weight) || undefined,
        box: { x, y, w, h, align: m.align === 'center' || m.align === 'right' ? m.align : 'left' },
      });
    }
  } catch {
    // Without it, positions come from the drawing.
  }
  return boxes;
}

/** Lays the SVG out in a frame where scripts can't run, and hands it to `read`. */
async function measure<T>(root: Element, read: (svg: SVGSVGElement) => T): Promise<T> {
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-same-origin');
  frame.style.cssText = `position:fixed;left:-99999px;top:0;width:${DESIGN_LAYOUT.width}px;height:2000px;border:0;visibility:hidden`;
  document.body.appendChild(frame);
  try {
    const doc = frame.contentDocument!;
    doc.body.style.margin = '0';
    const svg = doc.importNode(root, true) as unknown as SVGSVGElement;
    svg.style.display = 'block';
    doc.body.appendChild(svg);
    return read(svg);
  } finally {
    frame.remove();
  }
}

async function draw(root: Element, height: number): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(root)], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => {
      throw new DesignError('This SVG can’t be drawn. Export it again and retry.');
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(DESIGN_LAYOUT.width * ART_SCALE);
    canvas.height = Math.round(height * ART_SCALE);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}
