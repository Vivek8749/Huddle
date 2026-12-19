/** Design the page header in Canva or Figma: open the layout, then bring the finished file back. */
import {
  type CustomDesign,
  DESIGN_COLOURS,
  DESIGN_SLOTS,
  DESIGN_SOURCES,
  type DesignSource,
  type EventDetails,
  type OrganizerEventView,
  REQUIRED_SLOTS,
} from '@huddle/contracts';
import { AlertTriangle, ArrowLeft, ArrowUpRight, Check, Download, FileUp, Loader2, X } from 'lucide-react';
import { type DragEvent, useEffect, useRef, useState } from 'react';
import { CustomHeader } from '../../../../components/site/CustomHeader';
import { cx } from '../../../../components/ui';
import { DESIGN_FILES, DesignError, type DetectedDesign, importDesign } from '../../../../lib/design-import';
import { uploadMedia } from '../../../../lib/media';
import './custom-design.css';
import { TOOLS } from './tools';

const COLOUR_NAMES = { page: 'Page', card: 'Cards', text: 'Text', accent: 'Buttons' };

export function CustomDesignDialog({
  eventId,
  details,
  initialSource,
  onClose,
  onImported,
}: {
  eventId: string;
  details: EventDetails;
  initialSource?: DesignSource;
  onClose: () => void;
  onImported: (design: CustomDesign, view: OrganizerEventView) => void;
}) {
  const [source, setSource] = useState<DesignSource | null>(initialSource ?? null);
  const [opened, setOpened] = useState(false);
  const [busy, setBusy] = useState<'read' | 'save' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [design, setDesign] = useState<DetectedDesign | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const tool = source && TOOLS[source];

  useEffect(() => panel.current?.focus(), []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  useEffect(() => () => void (design && URL.revokeObjectURL(design.artUrl)), [design]);

  function openTool(kind: DesignSource) {
    const { templateUrl, starter, home } = TOOLS[kind];
    if (!templateUrl) download(starter);
    window.open(templateUrl ?? home, '_blank', 'noopener');
    setOpened(true);
  }

  async function read(file: File | undefined) {
    if (!file || busy) return;
    setBusy('read');
    setError(null);
    setDesign(null);
    try {
      setDesign(await importDesign(file, source ?? (file.name.toLowerCase().endsWith('.svg') ? 'figma' : 'canva')));
    } catch (err) {
      if (!(err instanceof DesignError)) console.error(err);
      setError(err instanceof DesignError ? err.message : 'This file couldn’t be read. Export it again and retry.');
    } finally {
      setBusy(null);
    }
  }

  async function use() {
    if (!design) return;
    setBusy('save');
    setError(null);
    try {
      const { mediaId, view } = await uploadMedia(eventId, design.art);
      onImported(
        { on: true, source: design.source, artMediaId: mediaId, slots: design.slots as CustomDesign['slots'], colors: design.colors },
        view,
      );
    } catch (err) {
      setError((err as Error).message);
      setBusy(null);
    }
  }

  const drop = {
    onDragOver: (event: DragEvent) => {
      event.preventDefault();
      setDragging(true);
    },
    onDragLeave: (event: DragEvent) => !event.currentTarget.contains(event.relatedTarget as Node) && setDragging(false),
    onDrop: (event: DragEvent) => {
      event.preventDefault();
      setDragging(false);
      void read(event.dataTransfer.files[0]);
    },
  };

  return (
    <div className="design-import">
      <div ref={panel} className="design-import__panel" role="dialog" aria-modal="true" aria-labelledby="design-import-title" tabIndex={-1} {...drop}>
        <header>
          {(tool || design) && (
            <button
              type="button"
              aria-label="Back"
              onClick={() => {
                setError(null);
                if (design) setDesign(null);
                else setSource(null);
                setOpened(false);
              }}
            >
              <ArrowLeft />
            </button>
          )}
          <h2 id="design-import-title">{design ? 'Check your design' : tool ? `Design in ${tool.name}` : 'Design your own page'}</h2>
          <button type="button" aria-label="Close" onClick={onClose}>
            <X />
          </button>
        </header>

        {design ? (
          <Result design={design} details={details} />
        ) : tool ? (
          <ol className="design-import__steps">
            <li>
              <h3>Open the Huddle layout</h3>
              <button type="button" className="design-import__main" onClick={() => openTool(source)}>
                Open in {tool.name} <ArrowUpRight />
              </button>
              {opened && !tool.templateUrl && <p role="status">{tool.openSteps}</p>}
              {tool.templateUrl && (
                <a href={tool.starter.href} download={tool.starter.filename}>
                  <Download /> Or download the layout file
                </a>
              )}
            </li>
            <li>
              <h3>Make it yours</h3>
              <p>
                Change colours, photos, shapes and fonts, and move things around. Keep the words in curly brackets, such as <code>{'{title}'}</code>. Huddle replaces
                them with your live event details.
              </p>
            </li>
            <li>
              <h3>Bring it back</h3>
              <p>{tool.exportSteps}</p>
            </li>
          </ol>
        ) : (
          <div className="design-import__tools">
            {DESIGN_SOURCES.map((key) => (
              <button key={key} type="button" className={`is-${key}`} onClick={() => setSource(key)}>
                <strong>{TOOLS[key].name}</strong>
                <span>{TOOLS[key].tagline}</span>
              </button>
            ))}
          </div>
        )}

        {error && (
          <p className="design-import__error" role="alert">
            <AlertTriangle aria-hidden /> {error}
          </p>
        )}

        {design ? (
          <footer>
            <button type="button" className="design-import__quiet" onClick={() => input.current?.click()} disabled={!!busy}>
              Choose another file
            </button>
            <button type="button" className="design-import__main" onClick={() => void use()} disabled={!!busy || design.missing.length > 0}>
              {busy === 'save' ? <Loader2 className="animate-spin" /> : <Check />} {busy === 'save' ? 'Adding…' : 'Use this design'}
            </button>
          </footer>
        ) : (
          <button type="button" className={cx('design-import__drop', dragging && 'is-dragging')} onClick={() => input.current?.click()} disabled={busy === 'read'}>
            {busy === 'read' ? <Loader2 className="animate-spin" /> : <FileUp />}
            <strong>{busy === 'read' ? 'Looking for your layout…' : tool ? 'Drop the finished file here' : 'Already have a finished file? Drop it here'}</strong>
            <span>PDF from Canva, or SVG or PDF from Figma</span>
          </button>
        )}
        <input
          ref={input}
          type="file"
          accept={`${DESIGN_FILES},.fig,.pptx`}
          hidden
          onChange={(event) => {
            void read(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
      </div>
    </div>
  );
}

function Result({ design, details }: { design: DetectedDesign; details: EventDetails }) {
  const complete = design.missing.length === 0;
  return (
    <div className="design-import__result">
      <div className="design-import__preview">
        {complete ? (
          <CustomHeader
            design={{ on: true, source: design.source, artMediaId: 'preview', slots: design.slots as CustomDesign['slots'], colors: design.colors }}
            artUrl={design.artUrl}
            details={details}
            registerHref="#"
          />
        ) : (
          <img src={design.artUrl} alt="Your artwork" />
        )}
      </div>
      <p className="design-import__verdict">
        {complete
          ? 'Layout found. Your event details are in place and will stay up to date.'
          : `Almost there. Add ${design.missing.map((s) => `{${s}}`).join(', ')} back to the design, then export it again.`}
      </p>
      <ul className="design-import__found">
        {DESIGN_SLOTS.map((slot) => {
          const found = !!design.slots[slot];
          const required = (REQUIRED_SLOTS as readonly string[]).includes(slot);
          return (
            <li key={slot} className={cx(found ? 'is-found' : required && 'is-missing')}>
              {found ? <Check aria-label="Found" /> : required ? <X aria-label="Missing" /> : null} {`{${slot}}`}
              {!found && !required && ' not used'}
            </li>
          );
        })}
      </ul>
      <ul className="design-import__colours" aria-label="Page colours">
        {DESIGN_COLOURS.map((name) => (
          <li key={name}>
            <i style={{ background: design.colors[name] }} /> {COLOUR_NAMES[name]}
            {!design.foundColors.includes(name) && ' (Huddle’s)'}
          </li>
        ))}
      </ul>
      {design.notes.map((note) => (
        <p key={note} className="design-import__note">
          <AlertTriangle aria-hidden /> {note}
        </p>
      ))}
    </div>
  );
}

function download({ href, filename }: { href: string; filename: string }) {
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  link.click();
}
