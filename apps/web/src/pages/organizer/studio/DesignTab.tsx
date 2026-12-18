/**
 * "Design" tab: three beginner-friendly steps.
 *  1. Add photos and videos.  2. Let the AI design the page from them.  3. Fine-tune (theme,
 *  colour, cover, gallery order, sections). Design changes go live when saved: they never
 *  change the facts guests rely on, so they don't need a reviewed update.
 */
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
import { ArrowDown, ArrowUp, Check, ImagePlus, Loader2, MessageSquareQuote, Plus, Sparkles, Star, Trash2, Video, X } from 'lucide-react';
import { type DragEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { SitePage, ThemeThumb } from '../../../components/site/SitePage';
import { ACCENT_PRESETS } from '../../../components/site/themes';
import { Button, cx, useToast } from '../../../components/ui';
import { api } from '../../../lib/api';
import { ACCEPT, uploadMedia } from '../../../lib/media';

const SECTION_LABELS: Record<SiteSection, string> = { gallery: 'Photo gallery', schedule: 'Schedule', venues: 'Where to go', notes: 'Good to know' };
const STYLE_IDEAS = ['Cosy and wintry', 'Bold and loud', 'Clean and professional', 'Dark and dreamy', 'Elegant and calm'];
const PROMPT_LABELS = ['Don’t miss', 'Getting there', 'Bring along', 'Dress code', 'Good to know', 'Why come'];

interface Upload {
  id: number;
  name: string;
  progress: number;
  error?: string;
}

export function DesignTab({ view, onChange }: { view: OrganizerEventView; onChange: (v: OrganizerEventView) => void }) {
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
  const media = view.media;
  const used = new Set(site.blocks.flatMap((b) => (b.type === 'media' ? [b.mediaId] : [])));
  const room = MEDIA_LIMITS.perEvent - media.length;

  // Server-side changes (AI design, deleted media) replace the saved design.
  useEffect(() => {
    if (JSON.stringify(view.site) !== JSON.stringify(saved)) {
      setSaved(view.site);
      setSite(view.site);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.site]);

  const patch = (p: Partial<SiteDesign>) => setSite((s) => ({ ...s, ...p }));

  async function addFiles(files: FileList | File[]) {
    const list = Array.from(files).slice(0, Math.max(0, room));
    if (files.length > list.length) toast(`Only ${MEDIA_LIMITS.perEvent} photos and videos per event. Some were skipped.`, 'error');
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
            : { ...s, blocks: [...s.blocks, { type: 'media', mediaId, caption: '' }] },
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
    if (!window.confirm('Remove this from your page and delete the file?')) return;
    try {
      const next = await api.deleteMedia(eventId, m.id);
      setSite((s) => ({
        ...s,
        heroMediaId: s.heroMediaId === m.id ? null : s.heroMediaId,
        blocks: s.blocks.filter((b) => b.type !== 'media' || b.mediaId !== m.id),
      }));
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
    if (dirty && !window.confirm('The AI will replace your unsaved design changes. Continue?')) return;
    setBusy('ai');
    setReply(null);
    try {
      const res = await api.designSite(eventId, style);
      setReply(res.reply);
      onChange(res.view);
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
    patch({ hidden: site.hidden.includes(s) ? site.hidden.filter((x) => x !== s) : [...site.hidden, s] });

  return (
    <div className="pb-24">
      <div className="mx-auto max-w-3xl space-y-8 px-5 py-6">
        {/* 1. Media */}
        <Step n={1} title="Add photos and videos" hint="Posters, last year’s crowd, the venue, the performers. Short clips (up to 90 s) work too.">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={cx('rounded-2xl border-2 border-dashed p-4 transition-colors', dragging ? 'border-cue-500 bg-cue-50' : 'border-slate-300 bg-white')}
          >
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {media.map((m) => (
                <MediaTile
                  key={m.id}
                  m={m}
                  cover={site.heroMediaId === m.id}
                  inGallery={used.has(m.id)}
                  onCover={() => patch({ heroMediaId: m.id })}
                  onGallery={() => patch({ blocks: [...site.blocks, { type: 'media', mediaId: m.id, caption: '' }] })}
                  onAlt={(t) => void saveAlt(m, t)}
                  onRemove={() => void removeMedia(m)}
                />
              ))}
              {uploads.map((u) => (
                <div key={u.id} className="flex aspect-square flex-col items-center justify-center gap-2 rounded-xl bg-slate-50 p-3 text-center text-xs ring-1 ring-slate-200">
                  {u.error ? (
                    <>
                      <p className="text-rose-700">{u.error}</p>
                      <button className="font-semibold text-slate-600 underline" onClick={() => setUploads((x) => x.filter((y) => y.id !== u.id))}>
                        Dismiss
                      </button>
                    </>
                  ) : (
                    <>
                      <Loader2 className="size-5 animate-spin text-slate-400" aria-hidden />
                      <p className="w-full truncate text-slate-600">{u.name}</p>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                        <div className="h-full bg-cue-500 transition-all" style={{ width: `${Math.round(u.progress * 100)}%` }} />
                      </div>
                    </>
                  )}
                </div>
              ))}
              {room > 0 && (
                <button
                  onClick={() => fileInput.current?.click()}
                  className="flex aspect-square flex-col items-center justify-center gap-2 rounded-xl bg-slate-50 text-sm font-semibold text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
                >
                  <ImagePlus className="size-6" aria-hidden />
                  Add photos
                  <span className="text-xs font-normal text-slate-400">or drop them here</span>
                </button>
              )}
            </div>
            <p className="mt-3 text-xs text-slate-500">
              {media.length} of {MEDIA_LIMITS.perEvent} used · Photos are resized for the web · Every upload is screened automatically.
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
        </Step>

        {/* 2. AI */}
        <Step n={2} title="Let the AI design your page" hint="It looks at your photos and event details, then picks a theme, colours, a cover and a gallery with short prompts.">
          <div className="card space-y-3 p-4">
            <label className="label" htmlFor="style">
              The vibe you want (optional)
            </label>
            <input id="style" className="input" maxLength={300} placeholder="e.g. cosy and wintry, with a bit of sparkle" value={style} onChange={(e) => setStyle(e.target.value)} />
            <div className="flex flex-wrap gap-1.5">
              {STYLE_IDEAS.map((s) => (
                <button key={s} onClick={() => setStyle(s)} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-200">
                  {s}
                </button>
              ))}
            </div>
            <Button variant="cue" busy={busy === 'ai'} icon={<Sparkles className="size-4" />} onClick={() => void design()}>
              {busy === 'ai' ? 'Designing…' : media.length ? 'Design my page' : 'Design my page (works best with photos)'}
            </Button>
            {reply && <p className="rounded-xl bg-cue-50 p-3 text-sm text-slate-800">{reply}</p>}
          </div>
        </Step>

        {/* 3. Fine-tune */}
        <Step n={3} title="Fine-tune" hint="Change anything. Nothing here changes your event details.">
          <div className="space-y-6">
            <div>
              <p className="label">Theme</p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {THEMES.map((t) => (
                  <button
                    key={t}
                    onClick={() => patch({ theme: t })}
                    aria-pressed={site.theme === t}
                    className={cx(
                      'rounded-xl bg-white p-2 text-left ring-1 transition',
                      site.theme === t ? 'ring-2 ring-cue-500' : 'ring-slate-200 hover:ring-slate-300',
                    )}
                  >
                    <ThemeThumb theme={t} accent={site.accent} />
                    <p className="mt-2 flex items-center gap-1 text-sm font-semibold">
                      {THEME_INFO[t].name} {site.theme === t && <Check className="size-4 text-cue-600" aria-hidden />}
                    </p>
                    <p className="text-xs text-slate-500">{THEME_INFO[t].bestFor}</p>
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs text-slate-500">{THEME_INFO[site.theme].description}</p>
            </div>

            <div>
              <p className="label">Accent colour</p>
              <div className="flex flex-wrap items-center gap-2">
                {ACCENT_PRESETS.map((c) => (
                  <button
                    key={c}
                    onClick={() => patch({ accent: c })}
                    className={cx('size-8 rounded-full ring-offset-2', site.accent === c && 'ring-2 ring-slate-900')}
                    style={{ background: c }}
                    aria-label={`Accent ${c}`}
                  />
                ))}
                <label className="inline-flex items-center gap-2 text-xs text-slate-600">
                  <input type="color" value={site.accent} onChange={(e) => patch({ accent: e.target.value })} className="size-8 cursor-pointer rounded" />
                  Custom
                </label>
              </div>
              {site.theme === 'classic' && <p className="mt-1 text-xs text-slate-500">The Classic header uses your invitation colours; the accent colours buttons and highlights.</p>}
            </div>

            <div>
              <p className="label">Gallery order</p>
              {site.blocks.length === 0 ? (
                <p className="text-sm text-slate-500">Add photos above or press “Design my page” to fill the gallery.</p>
              ) : (
                <ol className="space-y-2">
                  {site.blocks.map((b, i) => (
                    <li key={i} className="flex items-start gap-3 rounded-xl bg-white p-3 ring-1 ring-slate-200">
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
                          <div className="grid size-14 shrink-0 place-items-center rounded-lg bg-cue-50 text-cue-600">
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
                onClick={() => patch({ blocks: [...site.blocks, { type: 'prompt', label: 'Don’t miss', text: '' }] })}
              >
                Add a prompt card
              </Button>
            </div>

            <div>
              <p className="label">Show on the page</p>
              <div className="flex flex-wrap gap-2">
                {SITE_SECTIONS.map((s) => (
                  <label key={s} className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-white px-3 py-2 text-sm ring-1 ring-slate-200">
                    <input type="checkbox" checked={!site.hidden.includes(s)} onChange={() => toggleSection(s)} className="accent-cue-500" />
                    {SECTION_LABELS[s]}
                  </label>
                ))}
              </div>
            </div>
          </div>
        </Step>
      </div>

      <div className="border-t border-slate-200">
        <p className="mx-auto max-w-3xl px-5 py-3 text-xs font-semibold tracking-wide text-slate-500 uppercase">Live preview</p>
        <div className="mx-4 mb-6 overflow-hidden rounded-2xl ring-1 ring-slate-200">
          <SitePage details={details} site={site} media={media} registerHref={details.registration.enabled ? '#register' : null} />
        </div>
      </div>

      {dirty && (
        <div className="sticky bottom-0 z-20 border-t border-slate-200 bg-white/95 px-5 py-3 backdrop-blur">
          <div className="mx-auto flex max-w-3xl items-center gap-3">
            <p className="flex-1 text-sm text-slate-600">You have unsaved design changes.</p>
            <Button variant="ghost" size="sm" onClick={() => setSite(saved)}>
              Undo
            </Button>
            <Button variant="cue" busy={busy === 'save'} onClick={() => void save()}>
              Save design
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function Step({ n, title, hint, children }: { n: number; title: string; hint: string; children: ReactNode }) {
  return (
    <section>
      <div className="mb-3 flex items-start gap-3">
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-slate-900 text-sm font-bold text-white">{n}</span>
        <div>
          <h2 className="font-semibold text-slate-900">{title}</h2>
          <p className="text-sm text-slate-500">{hint}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

function Thumb({ m }: { m?: PublicMedia }) {
  if (!m) return <div className="size-14 shrink-0 rounded-lg bg-slate-100" />;
  return (
    <div className="relative size-14 shrink-0 overflow-hidden rounded-lg bg-slate-100">
      <img src={m.thumbUrl} alt="" className="size-full object-cover" />
      {m.kind === 'video' && <Video className="absolute right-1 bottom-1 size-3.5 text-white drop-shadow" aria-hidden />}
    </div>
  );
}

function IconBtn({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button onClick={onClick} disabled={disabled} aria-label={label} title={label} className="rounded-md p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30">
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
        {cover && <span className="absolute top-2 right-2 rounded-full bg-cue-500 px-2 py-0.5 text-[10px] font-bold text-slate-950">Cover</span>}
        <div className="absolute inset-x-0 bottom-0 flex justify-between gap-1 bg-gradient-to-t from-black/60 to-transparent p-1.5">
          <button onClick={onCover} disabled={cover} className="rounded-md bg-white/90 p-1 text-slate-700 hover:bg-white disabled:opacity-50" aria-label="Use as cover" title="Use as cover">
            <Star className="size-4" />
          </button>
          {!inGallery && (
            <button onClick={onGallery} className="rounded-md bg-white/90 px-1.5 text-[11px] font-semibold text-slate-700 hover:bg-white" title="Add to gallery">
              + Gallery
            </button>
          )}
          <button onClick={onRemove} className="rounded-md bg-white/90 p-1 text-rose-600 hover:bg-white" aria-label="Delete" title="Delete">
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
