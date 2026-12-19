/**
 * Shows the guest page at its real desktop or phone size, scaled to fit the space available.
 * It renders into an iframe so the page's own breakpoints and sticky bars behave as they do for guests.
 */
import { Monitor, ScanEye, Smartphone } from 'lucide-react';
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cx } from '../../../components/ui';
import './preview-frame.css';

/** `page` fits the whole page on screen; the other two scroll inside a device-sized window. */
export type PreviewMode = 'page' | 'desktop' | 'phone';

const DESKTOP_WIDTH = 1280;
const PHONE = { width: 390, height: 844 };
/** Below this the text is unreadable, so a very long page scrolls instead of shrinking further. */
const MIN_PAGE_SCALE = 0.36;

const MODES: Array<{ mode: PreviewMode; label: string; icon: ReactNode }> = [
  { mode: 'page', label: 'Whole page', icon: <ScanEye /> },
  { mode: 'desktop', label: 'Desktop', icon: <Monitor /> },
  { mode: 'phone', label: 'Phone', icon: <Smartphone /> },
];

const STORAGE_KEY = 'huddle.studio.preview';

/** The organizer's last choice. Phones start on the phone view, because a desktop page would be tiny there. */
export function usePreviewMode() {
  const [mode, setMode] = useState<PreviewMode>(() => {
    if (window.matchMedia('(max-width: 639px)').matches) return 'phone';
    const saved = localStorage.getItem(STORAGE_KEY);
    return MODES.some((m) => m.mode === saved) ? (saved as PreviewMode) : 'page';
  });
  const choose = (next: PreviewMode) => {
    localStorage.setItem(STORAGE_KEY, next);
    setMode(next);
  };
  return [mode, choose] as const;
}

export function PreviewModes({ mode, onChange }: { mode: PreviewMode; onChange: (mode: PreviewMode) => void }) {
  return (
    <div className="preview-modes" role="group" aria-label="Preview size">
      {MODES.map((m) => (
        <button
          key={m.mode}
          type="button"
          onClick={() => onChange(m.mode)}
          aria-pressed={mode === m.mode}
          aria-label={m.label}
          title={m.label}
        >
          {m.icon}
          <span>{m.label}</span>
        </button>
      ))}
    </div>
  );
}

function layout(mode: PreviewMode, pane: { width: number; height: number }, contentHeight: number) {
  // Not measured yet, or hidden behind the Edit tab on a phone.
  if (!pane.width || !pane.height) return { scale: 1, width: DESKTOP_WIDTH, height: 0 };
  if (mode === 'phone') {
    const scale = Math.min(1, pane.width / PHONE.width, Math.max(pane.height / PHONE.height, 0.6));
    return { scale, width: PHONE.width, height: Math.min(PHONE.height, pane.height / scale) };
  }
  if (mode === 'desktop') {
    const width = Math.max(DESKTOP_WIDTH, pane.width);
    const scale = pane.width / width;
    return { scale, width, height: pane.height / scale };
  }
  const height = contentHeight || pane.height;
  const fitWidth = Math.min(1, pane.width / DESKTOP_WIDTH);
  return { scale: Math.min(fitWidth, Math.max(pane.height / height, MIN_PAGE_SCALE)), width: DESKTOP_WIDTH, height };
}

export function PreviewFrame({ mode, title, children }: { mode: PreviewMode; title: string; children: ReactNode }) {
  const pane = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<Document | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [contentHeight, setContentHeight] = useState(0);

  useLayoutEffect(() => {
    const element = pane.current!;
    // Rounded down, so a fraction of a pixel never brings up a scrollbar.
    const measure = () =>
      setSize({ width: element.clientWidth, height: Math.floor(element.getBoundingClientRect().height) });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // The frame starts empty, so give it the app's own styles.
  useLayoutEffect(() => {
    if (!doc) return;
    doc.documentElement.lang = 'en';
    doc.body.style.margin = '0';
    const copies = [...document.head.querySelectorAll<HTMLElement>('style, link[rel="stylesheet"]')].map((node) => {
      const copy = node.cloneNode(true) as HTMLElement;
      if (node instanceof HTMLLinkElement && copy instanceof HTMLLinkElement) copy.href = node.href;
      doc.head.appendChild(copy);
      return copy;
    });
    return () => copies.forEach((copy) => copy.remove());
  }, [doc]);

  useLayoutEffect(() => {
    if (doc) doc.title = title;
  }, [doc, title]);

  // "Whole page" makes the frame as tall as the page, so full-height sections need a fixed screen height
  // to measure against. Without one they would grow with the frame, and the frame with them.
  useLayoutEffect(() => {
    if (!doc) return;
    const root = doc.documentElement;
    if (mode === 'page') root.style.setProperty('--site-vh', '8px');
    else root.style.removeProperty('--site-vh');
    root.style.overflow = mode === 'page' ? 'hidden' : '';
    // Phones draw scrollbars over the page, so one here would make the page narrower than it really is.
    root.style.scrollbarWidth = mode === 'phone' ? 'none' : 'thin';
    const measure = () => setContentHeight(doc.body.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(doc.body);
    return () => observer.disconnect();
  }, [doc, mode]);

  // Links such as "Register" would otherwise navigate the empty frame.
  useEffect(() => {
    if (!doc) return;
    const onClick = (event: MouseEvent) => {
      const anchor = (event.target as Element).closest('a');
      if (!anchor) return;
      const href = anchor.getAttribute('href') ?? '';
      if (!href.startsWith('#')) return;
      event.preventDefault();
      doc.getElementById(decodeURIComponent(href.slice(1)))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    doc.body.addEventListener('click', onClick);
    return () => doc.body.removeEventListener('click', onClick);
  }, [doc]);

  const { scale, width, height } = layout(mode, size, contentHeight);
  const box = { width: width * scale, height: Math.floor(height * scale) };

  return (
    <div ref={pane} className={cx('preview-pane', box.height > size.height && 'is-scrolling')}>
      <div className={cx('preview-device', `is-${mode}`)} style={box}>
        <iframe
          title={title}
          // The doctype matters: without it the frame uses quirks mode and the body always fills the frame.
          srcDoc="<!doctype html>"
          style={{ width, height, transform: `scale(${scale})` }}
          onLoad={(event) => setDoc(event.currentTarget.contentDocument)}
        />
        {doc && createPortal(children, doc.body)}
      </div>
    </div>
  );
}
