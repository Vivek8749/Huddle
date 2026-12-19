/** Works out the type sizes and line breaks of the e-invitation, so any headline and message fill the card. */
import { useEffect, useState } from 'react';

export const CARD = { width: 1080, height: 1350 };
export const HEADLINE_FONT = "Anton, Impact, 'Arial Narrow', sans-serif";
export const TEXT_FONT = "'DM Sans Variable', 'DM Sans', Helvetica, Arial, sans-serif";

const LEFT = 80;
const TEXT_WIDTH = CARD.width - LEFT * 2;
/** Space between the "You're invited" line and the ticket. */
const TOP = 176;
const BOTTOM = 916;
const GAP = 34;

const HEADLINE = { font: HEADLINE_FONT, weight: 400, lineHeight: 1.1, max: 290, min: 48 };
const MESSAGE = { font: TEXT_FONT, weight: 500, lineHeight: 1.38, sizes: [42, 38, 34, 31, 28, 25] };
/** Comfortable sizes. When the words are too long for both, the two shrink together. */
const COMFORTABLE = { headline: 120, message: 34 };

export interface TextBlock {
  lines: string[];
  size: number;
  lineHeight: number;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Distance from the top of a line to its baseline. */
  baseline: number;
}

let context: CanvasRenderingContext2D | null = null;

function measureAt100(font: string, weight: number) {
  context ??= document.createElement('canvas').getContext('2d')!;
  context.font = `${weight} 100px ${font}`;
  return context;
}

/** Width of `text` at font size 1. */
export function textWidth(text: string, font: string, weight: number): number {
  return measureAt100(font, weight).measureText(text).width / 100;
}

function baselineOf(font: string, weight: number, lineHeight: number): number {
  const m = measureAt100(font, weight).measureText('H');
  return lineHeight / 2 + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 200;
}

/** Breaks text into lines no wider than `max`, splitting a word only when it is too long for a whole line. */
export function wrapText(text: string, max: number, width: (text: string) => number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    if (!paragraph.trim()) {
      lines.push('');
      continue;
    }
    for (let word of paragraph.split(/\s+/).filter(Boolean)) {
      const joined = line ? `${line} ${word}` : word;
      if (width(joined) <= max) {
        line = joined;
        continue;
      }
      if (line) lines.push(line);
      while (width(word) > max && word.length > 1) {
        let cut = word.length - 1;
        while (cut > 1 && width(word.slice(0, cut)) > max) cut--;
        lines.push(word.slice(0, cut));
        word = word.slice(cut);
      }
      line = word;
    }
    if (line) lines.push(line);
  }
  return lines;
}

function fitHeadline(text: string, height: number): { lines: string[]; size: number } {
  const width = (s: string) => textWidth(s, HEADLINE.font, HEADLINE.weight);
  const longestWord = Math.max(0, ...text.split(/\s+/).map(width));
  for (let size = HEADLINE.max; size > HEADLINE.min; size -= 2) {
    if (longestWord * size > TEXT_WIDTH) continue;
    const lines = wrapText(text, TEXT_WIDTH / size, width);
    if (lines.length * size * HEADLINE.lineHeight <= height) return { lines, size };
  }
  return { lines: wrapText(text, TEXT_WIDTH / HEADLINE.min, width), size: HEADLINE.min };
}

/** The headline hangs from the top and the message sits just above the ticket. */
export function layoutCard(headline: string, message: string): { headline: TextBlock; message: TextBlock } {
  const shout = headline.toUpperCase();
  let best: { lines: string[]; size: number; messageLines: string[]; messageSize: number } | null = null;
  let bestScore = 0;
  for (const size of MESSAGE.sizes) {
    const lines = wrapText(message, TEXT_WIDTH / size, (s) => textWidth(s, MESSAGE.font, MESSAGE.weight));
    const room = BOTTOM - TOP - GAP - lines.length * size * MESSAGE.lineHeight;
    const fitted = fitHeadline(shout, room);
    const overflows = fitted.lines.length * fitted.size * HEADLINE.lineHeight > room;
    const score = overflows ? 0 : Math.min(fitted.size / COMFORTABLE.headline, size / COMFORTABLE.message);
    if (!best || score > bestScore || (!bestScore && overflows)) {
      best = { ...fitted, messageLines: lines, messageSize: size };
      bestScore = score;
    }
    if (bestScore >= 1) break;
  }
  const { lines, size, messageLines, messageSize } = best!;
  const block = (lines: string[], size: number, style: typeof HEADLINE | typeof MESSAGE) => {
    const lineHeight = size * style.lineHeight;
    return {
      lines,
      size,
      lineHeight,
      x: LEFT,
      width: TEXT_WIDTH,
      height: lines.length * lineHeight,
      baseline: size * baselineOf(style.font, style.weight, style.lineHeight),
    };
  };
  const top = block(lines, size, HEADLINE);
  const bottom = block(messageLines, messageSize, MESSAGE);
  return { headline: { ...top, y: TOP }, message: { ...bottom, y: BOTTOM - bottom.height } };
}

/** Text can only be measured once the card's fonts have loaded. Re-renders when they have. */
export function useCardFonts(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    void Promise.allSettled([
      document.fonts.load('400 100px Anton', 'H'),
      document.fonts.load("500 100px 'DM Sans Variable'", 'H'),
    ]).then(() => alive && setReady(true));
    return () => {
      alive = false;
    };
  }, []);
  return ready;
}
