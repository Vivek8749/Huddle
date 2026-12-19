/** Measuring and wrapping text to fit a box. */
import { useEffect, useState } from 'react';

let context: CanvasRenderingContext2D | null = null;

export function measureAt100(font: string, weight: number) {
  context ??= document.createElement('canvas').getContext('2d')!;
  context.font = `${weight} 100px ${font}`;
  return context;
}

/** Width of `text` at font size 1. */
export function textWidth(text: string, font: string, weight: number): number {
  return measureAt100(font, weight).measureText(text).width / 100;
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

/** Text can only be measured once its fonts have loaded. Re-renders when they have. `fonts` must not change. */
export function useFonts(fonts: readonly string[]): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    void Promise.allSettled(fonts.map((font) => document.fonts.load(font, 'H'))).then(() => alive && setReady(true));
    return () => {
      alive = false;
    };
  }, [fonts]);
  return ready;
}
