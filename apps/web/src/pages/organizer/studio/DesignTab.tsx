/** The visual designer for the event guest page. */
import {
  MEDIA_LIMITS,
  type OrganizerEventView,
  type PublicMedia,
  SITE_SECTIONS,
  type SiteBlock,
  type SiteDesign,
  type SiteSection,
  THEME_INFO,
  THEMES,
} from '@huddle/contracts';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ImagePlus,
  Loader2,
  MessageSquareQuote,
  Plus,
  RotateCcw,
  Sparkles,
  Star,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { type DragEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { ThemeThumb } from '../../../components/site/SitePage';
import { ACCENT_PRESETS } from '../../../components/site/themes';
import { Button, cx, useToast } from '../../../components/ui';
import { api } from '../../../lib/api';
import { ACCEPT, uploadMedia } from '../../../lib/media';
import { CustomDesignDialog } from './custom-design/CustomDesignDialog';
import './design-editor.css';
import { PreviewFrame, PreviewModes, usePreviewMode } from './PreviewFrame';
import { StudioSitePreview } from './StudioSitePreview';

const SECTION_LABELS: Record<SiteSection, string> = {
  gallery: 'Photo gallery',
  schedule: 'Schedule',
  venues: 'Where to go',
  notes: 'Good to know',
};
const STYLE_IDEAS = [
  'Cosy and wintry',
  'Bold and loud',
  'Clean and professional',
  'Dark and dreamy',
  'Elegant and calm',
];
const PROMPT_LABELS = ['Don’t miss', 'Getting there', 'Bring along', 'Dress code', 'Good to know', 'Why come'];

interface Upload {
  id: number;
  name: string;
  progress: number;
  error?: string;
}

export function DesignTab({
  view,
  onChange,
  onDirtyChange,
}: {
  view: OrganizerEventView;
  onChange: (v: OrganizerEventView) => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const toast = useToast();
  const eventId = view.event.id;
  const details = view.event.draft ?? view.event.published!;
  const [site, setSite] = useState<SiteDesign>(view.site);
  const [saved, setSaved] = useState<SiteDesign>(view.site);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [style, setStyle] = useState('');
  const [reply, setReply] = useState<string | null>(null);
  const [busy, setBusy] = useState<'ai' | 'save' | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const dirty = JSON.stringify(site) !== JSON.stringify(saved);
  const [importing, setImporting] = useState(false);
  const custom = site.custom;
  // Imported artwork belongs to the design, so it isn't offered as a photo.
  const imported = useRef(new Set(view.site.custom ? [view.site.custom.artMediaId] : []));
  const artIds = new Set([...imported.current, custom?.artMediaId, saved.custom?.artMediaId]);
  const media = view.media.filter((m) => !artIds.has(m.id));
  const used = new Set(site.blocks.flatMap((b) => (b.type === 'media' ? [b.mediaId] : [])));
  const room = MEDIA_LIMITS.perEvent - view.media.length;
  const [previewMode, setPreviewMode] = usePreviewMode();

  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);

  const patch = (p: Partial<SiteDesign>) => setSite((s) => ({ ...s, ...p }));

  /** Deletes imported artwork that none of these designs use, so it doesn't turn up as a photo. */
  async function dropUnusedArt(...inUse: Array<Pick<SiteDesign, 'custom'>>) {
    const kept = new Set(inUse.map((s) => s.custom?.artMediaId));
    for (const id of [...imported.current].filter((art) => !kept.has(art))) {
      try {
        onChange(await api.deleteMedia(eventId, id));
      } catch {
        // It stays under Photos & video, where the organizer can remove it.
      }
      imported.current.delete(id);
    }
  }

  async function addFiles(files: FileList | File[]) {
    const list = Array.from(files).slice(0, Math.max(0, room));
    if (files.length > list.length)
      toast(`Only ${MEDIA_LIMITS.perEvent} photos and videos per event. Some were skipped.`, 'error');
    for (const file of list) {
      const id = Date.now() + Math.random();
      setUploads((u) => [...u, { id, name: file.name, progress: 0 }]);
      try {
        const { mediaId, view: next } = await uploadMedia(eventId, file, (p) =>
          setUploads((u) => u.map((x) => (x.id === id ? { ...x, progress: p } : x))),
        );
        onChange(next);
        // New media becomes the cover if there is none, otherwise it joins the gallery.
        setSite((s) =>
          s.heroMediaId === null
            ? { ...s, heroMediaId: mediaId }
            : {
                ...s,
                blocks: [...s.blocks, { type: 'media', mediaId, caption: '' }],
              },
        );
        setUploads((u) => u.filter((x) => x.id !== id));
      } catch (err) {
        setUploads((u) => u.map((x) => (x.id === id ? { ...x, error: (err as Error).message } : x)));
      }
    }
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files.length) void addFiles(e.dataTransfer.files);
  }

  async function removeMedia(m: PublicMedia) {
    if (
      !window.confirm(
        `Remove “${m.altText || 'this media'}” from the page and delete the file${dirty ? '? Unsaved design changes will be kept.' : '?'}`,
      )
    )
      return;
    try {
      const next = await api.deleteMedia(eventId, m.id);
      const nextSite = {
        ...site,
        heroMediaId: site.heroMediaId === m.id ? null : site.heroMediaId,
        blocks: site.blocks.filter((b) => b.type !== 'media' || b.mediaId !== m.id),
      };
      setSite(nextSite);
      setSaved(next.site);
      onChange(next);
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  async function saveAlt(m: PublicMedia, altText: string) {
    if (altText.trim() === m.altText) return;
    try {
      onChange(await api.updateMedia(eventId, m.id, altText.trim()));
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  async function design() {
    const audienceMessage =
      view.event.status === 'published'
        ? 'AI design will immediately update the page guests see.'
        : 'AI design will be saved to your draft.';
    if (!window.confirm(`${dirty ? 'This will replace your unsaved edits. ' : ''}${audienceMessage} Continue?`)) return;
    setBusy('ai');
    setReply(null);
    try {
      const res = await api.designSite(eventId, style);
      setReply(res.reply);
      setSaved(res.view.site);
      setSite(res.view.site);
      onChange(res.view);
      void dropUnusedArt(res.view.site);
      toast('Your page has a new look', 'success');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    setBusy('save');
    try {
      const next = await api.saveSite(eventId, site);
      setSaved(next.site);
      setSite(next.site);
      onChange(next);
      void dropUnusedArt(next.site);
      toast(view.event.status === 'published' ? 'Design saved. Guests see it now.' : 'Design saved', 'success');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  }

  function move(i: number, d: -1 | 1) {
    const blocks = [...site.blocks];
    const j = i + d;
    if (j < 0 || j >= blocks.length) return;
    [blocks[i], blocks[j]] = [blocks[j]!, blocks[i]!];
    patch({ blocks });
  }
  const setBlock = (i: number, b: SiteBlock) => patch({ blocks: site.blocks.map((x, k) => (k === i ? b : x)) });
  const dropBlock = (i: number) => patch({ blocks: site.blocks.filter((_, k) => k !== i) });
  const toggleSection = (s: SiteSection) =>
    patch({
      hidden: site.hidden.includes(s) ? site.hidden.filter((x) => x !== s) : [...site.hidden, s],
    });

  const [open, setOpen] = useState('theme');
  const [mode, setMode] = useState<'edit' | 'preview'>('edit');
  const section = (id: string, title: string, icon: ReactNode, children: ReactNode, hint?: string) => (
    <section className="design-section">
      <button
        className="design-section__trigger"
        onClick={() => setOpen(open === id ? '' : id)}
        aria-expanded={open === id}
      >
        <span className="design-section__icon">{icon}</span>
        <span className="min-w-0 flex-1 text-left">
          <strong>{title}</strong>
          {hint && <small>{hint}</small>}
        </span>
        <ChevronDown className={cx('size-4 transition-transform', open === id && 'rotate-180')} aria-hidden />
      </button>
      {open === id && <div className="design-section__body">{children}</div>}
    </section>
  );
  const mediaPanel = (
    <div className="space-y-3">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cx('design-dropzone', dragging && 'is-dragging')}
      >
        <div className="grid grid-cols-2 gap-2">
          {media.map((m) => (
            <MediaTile
              key={m.id}
              m={m}
              cover={site.heroMediaId === m.id}
              inGallery={used.has(m.id)}
              onCover={() => patch({ heroMediaId: site.heroMediaId === m.id ? null : m.id })}
              onGallery={() =>
                patch({
                  blocks: [...site.blocks, { type: 'media', mediaId: m.id, caption: '' }],
                })
              }
              onAlt={(t) => void saveAlt(m, t)}
              onRemove={() => void removeMedia(m)}
            />
          ))}
          {uploads.map((u) => (
            <div
              key={u.id}
              className="flex aspect-square flex-col items-center justify-center gap-2 rounded-xl bg-slate-50 p-3 text-center text-xs ring-1 ring-slate-200"
            >
              {u.error ? (
                <>
                  <p className="text-rose-700">{u.error}</p>
                  <button
                    className="font-semibold underline"
                    onClick={() => setUploads((x) => x.filter((y) => y.id !== u.id))}
                  >
                    Dismiss
                  </button>
                </>
              ) : (
                <>
                  <Loader2 className="size-5 animate-spin text-slate-400" aria-hidden />
                  <p className="w-full truncate">{u.name}</p>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                    <div className="h-full bg-[#fa461f]" style={{ width: `${Math.round(u.progress * 100)}%` }} />
                  </div>
                </>
              )}
            </div>
          ))}
          {room > 0 && (
            <button
              onClick={() => fileInput.current?.click()}
              className="flex aspect-square flex-col items-center justify-center gap-2 rounded-xl bg-[#fff2d9] text-sm font-semibold text-[#32142f] ring-1 ring-[#ffa7c6]/40 hover:bg-[#ffe8c0]"
            >
              <ImagePlus className="size-6" aria-hidden />
              Add photos
              <span className="text-xs font-normal opacity-60">or drop them here</span>
            </button>
          )}
        </div>
        <p className="mt-3 text-xs text-slate-500">
          {view.media.length} of {MEDIA_LIMITS.perEvent} used · Photos and videos are resized for the web.
        </p>
        <input
          ref={fileInput}
          type="file"
          accept={ACCEPT}
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files) void addFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </div>
    </div>
  );
  const themePanel = (
    <>
      <div className="grid grid-cols-2 gap-2">
        {THEMES.map((t) => (
          <button
            key={t}
            onClick={() => patch({ theme: t, ...(custom && { custom: { ...custom, on: false } }) })}
            aria-pressed={!custom?.on && site.theme === t}
            className={cx('design-theme', !custom?.on && site.theme === t && 'is-selected')}
          >
            <ThemeThumb theme={t} accent={site.accent} />
            <span>
              {THEME_INFO[t].name}
              {!custom?.on && site.theme === t && <Check className="size-3.5" aria-hidden />}
            </span>
          </button>
        ))}
        <button
          type="button"
          onClick={() => (custom ? patch({ custom: { ...custom, on: true } }) : setImporting(true))}
          aria-pressed={!!custom?.on}
          className={cx('design-theme design-custom', custom?.on && 'is-selected')}
        >
          <span className="design-custom__art">
            {custom && <img src={view.media.find((m) => m.id === custom.artMediaId)?.thumbUrl} alt="" />}
          </span>
          <span className="design-custom__text">
            <strong>
              Custom design {custom?.on && <Check className="size-3.5" aria-hidden />}
            </strong>
            {custom ? `From ${custom.source === 'canva' ? 'Canva' : 'Figma'}` : 'Make your own in Canva or Figma'}
          </span>
        </button>
        {custom && (
          <div className="design-custom-actions">
            <button type="button" onClick={() => setImporting(true)}>
              Import a new version
            </button>
            <button type="button" onClick={() => patch({ custom: undefined })}>
              Remove
            </button>
          </div>
        )}
      </div>
      <p className="mt-2 text-xs text-slate-500">
        {custom?.on ? 'Your own header and colours. Event details on it stay live.' : THEME_INFO[site.theme].description}
      </p>
      <div hidden={custom?.on}>
      <p className="label mt-4">Accent colour</p>
      <div className="flex flex-wrap items-center gap-2">
        {ACCENT_PRESETS.map((c) => (
          <button
            key={c}
            onClick={() => patch({ accent: c })}
            className={cx('design-swatch', site.accent === c && 'is-selected')}
            style={{ background: c }}
            aria-label={`Accent ${c}`}
            aria-pressed={site.accent === c}
          />
        ))}
        <label className="inline-flex items-center gap-2 text-xs text-slate-600">
          <input
            type="color"
            value={site.accent}
            onChange={(e) => patch({ accent: e.target.value })}
            className="size-7 cursor-pointer rounded"
          />{' '}
          Custom
        </label>
      </div>
      </div>
    </>
  );
  const aiPanel = (
    <div className="space-y-3">
      <label className="label" htmlFor="style">
        The vibe you want
      </label>
      <input
        id="style"
        className="input"
        maxLength={300}
        placeholder="e.g. cosy and wintry"
        value={style}
        onChange={(e) => setStyle(e.target.value)}
      />
      <div className="flex flex-wrap gap-1.5">
        {STYLE_IDEAS.map((s) => (
          <button
            key={s}
            onClick={() => setStyle(s)}
            className="rounded-full bg-[#fff2d9] px-2.5 py-1 text-xs font-medium text-[#32142f] hover:bg-[#ffe8c0]"
          >
            {s}
          </button>
        ))}
      </div>
      <Button variant="cue" busy={busy === 'ai'} icon={<Sparkles className="size-4" />} onClick={() => void design()}>
        {busy === 'ai' ? 'Designing…' : 'Design my page'}
      </Button>
      {reply && <p className="rounded-xl bg-[#fff2d9] p-3 text-sm text-[#32142f]">{reply}</p>}
    </div>
  );
  const galleryPanel = (
    <>
      <p className="label">Gallery order</p>
      {site.blocks.length === 0 ? (
        <p className="text-sm text-slate-500">Add photos above or let AI fill the gallery.</p>
      ) : (
        <ol className="space-y-2">
          {site.blocks.map((b, i) => (
            <li key={i} className="flex items-start gap-2 rounded-xl bg-white p-2 ring-1 ring-slate-200">
              {b.type === 'media' ? (
                <>
                  <Thumb m={media.find((m) => m.id === b.mediaId)} />
                  <input
                    className="input flex-1"
                    placeholder="Caption (optional)"
                    maxLength={160}
                    value={b.caption}
                    onChange={(e) => setBlock(i, { ...b, caption: e.target.value })}
                  />
                </>
              ) : (
                <>
                  <div className="grid size-12 shrink-0 place-items-center rounded-lg bg-[#fff2d9] text-[#fa461f]">
                    <MessageSquareQuote className="size-5" aria-hidden />
                  </div>
                  <div className="flex-1 space-y-1.5">
                    <input
                      className="input font-semibold"
                      list="prompt-labels"
                      maxLength={60}
                      value={b.label}
                      onChange={(e) => setBlock(i, { ...b, label: e.target.value })}
                      aria-label="Prompt title"
                    />
                    <textarea
                      className="input"
                      rows={2}
                      maxLength={400}
                      value={b.text}
                      onChange={(e) => setBlock(i, { ...b, text: e.target.value })}
                      aria-label="Prompt text"
                    />
                  </div>
                </>
              )}
              <div className="flex shrink-0 flex-col">
                <IconBtn label="Move up" onClick={() => move(i, -1)} disabled={i === 0}>
                  <ArrowUp className="size-4" />
                </IconBtn>
                <IconBtn label="Move down" onClick={() => move(i, 1)} disabled={i === site.blocks.length - 1}>
                  <ArrowDown className="size-4" />
                </IconBtn>
                <IconBtn label="Remove from gallery" onClick={() => dropBlock(i)}>
                  <X className="size-4" />
                </IconBtn>
              </div>
            </li>
          ))}
        </ol>
      )}
      <datalist id="prompt-labels">
        {PROMPT_LABELS.map((l) => (
          <option key={l} value={l} />
        ))}
      </datalist>
      <Button
        variant="secondary"
        size="sm"
        className="mt-2"
        icon={<Plus className="size-4" />}
        disabled={site.blocks.length >= 40}
        onClick={() =>
          patch({
            blocks: [...site.blocks, { type: 'prompt', label: 'Don’t miss', text: '' }],
          })
        }
      >
        Add a prompt card
      </Button>
      <p className="label mt-5">Show on the page</p>
      <div className="space-y-1.5">
        {SITE_SECTIONS.map((s) => (
          <label key={s} className="flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={!site.hidden.includes(s)}
              onChange={() => toggleSection(s)}
              className="accent-[#fa461f]"
            />
            {SECTION_LABELS[s]}
          </label>
        ))}
      </div>
    </>
  );
  return (
    <div className="design-editor">
      <div className="design-mobile-tabs">
        <button
          className={cx(mode === 'edit' && 'is-active')}
          onClick={() => setMode('edit')}
          aria-pressed={mode === 'edit'}
        >
          Edit
        </button>
        <button
          className={cx(mode === 'preview' && 'is-active')}
          onClick={() => setMode('preview')}
          aria-pressed={mode === 'preview'}
        >
          Preview
        </button>
      </div>
      <aside className={cx('design-controls', mode === 'preview' && 'mobile-hidden')}>
        <div className="design-controls__intro">
          <div>
            <h2>Page design</h2>
            <p>
              {view.event.status === 'published'
                ? 'Guests see saved changes immediately.'
                : 'Your design stays private until you publish.'}
            </p>
          </div>
          {dirty && <span className="design-dirty">Unsaved</span>}
        </div>
        {section('theme', 'Theme', <span className="design-dot" />, themePanel, custom?.on ? 'Custom design' : THEME_INFO[site.theme].name)}
        {section('media', 'Photos & video', <ImagePlus className="size-4" />, mediaPanel, `${media.length} added`)}
        {section('gallery', 'Gallery & sections', <MessageSquareQuote className="size-4" />, galleryPanel)}
        {section('ai', 'AI design', <Sparkles className="size-4" />, aiPanel, 'Generate a starting point')}
      </aside>
      <section className={cx('design-preview-pane', mode === 'edit' && 'mobile-hidden', dirty && 'has-unsaved')}>
        <div className="design-preview-head">
          <h2>Live preview</h2>
          <PreviewModes mode={previewMode} onChange={setPreviewMode} />
        </div>
        <div className="preview-canvas">
          <PreviewFrame mode={previewMode} title={`${details.title || 'Event'} preview`}>
            <StudioSitePreview view={view} details={details} site={site} media={view.media} />
          </PreviewFrame>
        </div>
      </section>
      {importing && (
        <CustomDesignDialog
          eventId={eventId}
          details={details}
          initialSource={custom?.source}
          onClose={() => setImporting(false)}
          onImported={(design, next) => {
            onChange(next);
            patch({ custom: design });
            imported.current.add(design.artMediaId);
            void dropUnusedArt(saved, { custom: design });
            setImporting(false);
            toast('Design added. Save it when you’re happy.', 'success');
          }}
        />
      )}
      {dirty && (
        <div className="design-savebar">
          <span>
            <strong>Unsaved changes</strong>
            <small>Your preview updates instantly.</small>
          </span>
          <button
            className="design-undo"
            onClick={() => {
              setSite(saved);
              void dropUnusedArt(saved);
            }}
          >
            <RotateCcw className="size-4" />
            Undo
          </button>
          <Button className="design-save" variant="cue" busy={busy === 'save'} onClick={() => void save()}>
            Save design
          </Button>
        </div>
      )}
    </div>
  );
}

function Thumb({ m }: { m?: PublicMedia }) {
  if (!m) return <div className="size-14 shrink-0 rounded-lg bg-slate-100" />;
  return (
    <div className="relative size-14 shrink-0 overflow-hidden rounded-lg bg-slate-100">
      <img src={m.thumbUrl} alt="" className="size-full object-cover" />
      {m.kind === 'video' && (
        <Video className="absolute right-1 bottom-1 size-3.5 text-white drop-shadow" aria-hidden />
      )}
    </div>
  );
}

function IconBtn({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="rounded-md p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
    >
      {children}
    </button>
  );
}

function MediaTile({
  m,
  cover,
  inGallery,
  onCover,
  onGallery,
  onAlt,
  onRemove,
}: {
  m: PublicMedia;
  cover: boolean;
  inGallery: boolean;
  onCover: () => void;
  onGallery: () => void;
  onAlt: (text: string) => void;
  onRemove: () => void;
}) {
  const [alt, setAlt] = useState(m.altText);
  useEffect(() => setAlt(m.altText), [m.altText]);
  return (
    <div className={cx('overflow-hidden rounded-xl bg-white ring-1', cover ? 'ring-2 ring-cue-500' : 'ring-slate-200')}>
      <div className="group relative aspect-square bg-slate-100">
        <img src={m.thumbUrl} alt="" className="size-full object-cover" />
        {m.kind === 'video' && (
          <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-semibold text-white">
            <Video className="size-3" aria-hidden /> Video
          </span>
        )}
        {cover && (
          <span className="absolute top-2 right-2 rounded-full bg-cue-500 px-2 py-0.5 text-[10px] font-bold text-slate-950">
            Cover
          </span>
        )}
        <div className="absolute inset-x-0 bottom-0 flex justify-between gap-1 bg-gradient-to-t from-black/60 to-transparent p-1.5">
          <button
            onClick={onCover}
            className="rounded-md bg-white/90 p-1 text-slate-700 hover:bg-white"
            aria-label={cover ? 'Clear cover' : 'Use as cover'}
            title={cover ? 'Clear cover' : 'Use as cover'}
          >
            <Star className="size-4" />
          </button>
          {!inGallery && (
            <button
              onClick={onGallery}
              className="rounded-md bg-white/90 px-1.5 text-[11px] font-semibold text-slate-700 hover:bg-white"
              title="Add to gallery"
            >
              + Gallery
            </button>
          )}
          <button
            onClick={onRemove}
            className="rounded-md bg-white/90 p-1 text-rose-600 hover:bg-white"
            aria-label="Delete"
            title="Delete"
          >
            <Trash2 className="size-4" />
          </button>
        </div>
      </div>
      <input
        className="w-full border-t border-slate-100 px-2 py-1.5 text-xs placeholder:text-slate-400 focus:outline-none"
        placeholder="Describe it (for screen readers)"
        maxLength={200}
        value={alt}
        onChange={(e) => setAlt(e.target.value)}
        onBlur={() => onAlt(alt)}
      />
    </div>
  );
}
