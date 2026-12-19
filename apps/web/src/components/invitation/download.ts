/** Saves the e-invitation as a PNG. */
import anton from '@fontsource/anton/files/anton-latin-400-normal.woff2?url';
import dmSans from '@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2?url';
import { CARD } from './layout';

async function dataUrl(url: string): Promise<string> {
  const blob = await (await fetch(url)).blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** An SVG drawn as an image can't use the page's fonts, so they travel inside it. */
async function fontFaces(): Promise<string> {
  const [headline, text] = await Promise.all([dataUrl(anton), dataUrl(dmSans)]);
  return `@font-face{font-family:Anton;font-weight:400;src:url(${headline}) format('woff2')}
@font-face{font-family:'DM Sans Variable';font-weight:100 1000;src:url(${text}) format('woff2')}`;
}

export async function downloadPng(card: SVGSVGElement, filename: string): Promise<void> {
  const svg = card.cloneNode(true) as SVGSVGElement;
  svg.setAttribute('width', String(CARD.width));
  svg.setAttribute('height', String(CARD.height));
  const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
  style.textContent = await fontFaces();
  svg.prepend(style);

  const url = URL.createObjectURL(
    new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml;charset=utf-8' }),
  );
  try {
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => {
      throw new Error('Could not render the invitation');
    });
    const canvas = document.createElement('canvas');
    canvas.width = CARD.width;
    canvas.height = CARD.height;
    canvas.getContext('2d')!.drawImage(img, 0, 0, CARD.width, CARD.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('Could not render the invitation');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  } finally {
    URL.revokeObjectURL(url);
  }
}
