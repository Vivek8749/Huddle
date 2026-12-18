/**
 * The themed event page: a hero built from the organizer's photos or video, a Hinge-style
 * gallery mixing pictures with short prompt cards, then the schedule, venues and notes.
 * Used by the public guest page and the organizer's preview.
 */
import {
  type EventDetails,
  formatRange,
  PALETTE_COLORS,
  type PublicMedia,
  type SiteBlock,
  type SiteDesign,
  type Theme,
} from '@huddle/contracts';
import { CalendarDays, MapPin, Ticket } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { EventBody, HeroFacts, type Highlight, type Skin, Sparkles } from '../EventView';
import { cx } from '../ui';
import { inkOn, THEME_STYLES } from './themes';

export interface SitePageProps {
  details: EventDetails;
  site: SiteDesign;
  media: PublicMedia[];
  highlight?: Highlight;
  aside?: ReactNode;
  /** Above the hero (organization bar). */
  top?: ReactNode;
  /** Between hero and body (latest-update banner). */
  banner?: ReactNode;
  /** Below the body (footer). */
  bottom?: ReactNode;
  /** "Live page · updated 2 min ago" chip in the hero, if given. */
  liveLabel?: string;
  /** Where the Register buttons point (#register); hidden when null. */
  registerHref?: string | null;
  bodyKey?: number;
}

export function SitePage(props: SitePageProps) {
  const { details, site, media, highlight, aside, top, banner, bottom, bodyKey } = props;
  const style = THEME_STYLES[site.theme];
  const byId = new Map(media.map((m) => [m.id, m]));
  const hero = (site.heroMediaId && byId.get(site.heroMediaId)) || null;
  const blocks = site.blocks.filter((b) => b.type === 'prompt' || byId.has(b.mediaId));
  const vars = { '--accent': site.accent, '--accent-ink': inkOn(site.accent) } as CSSProperties;
  const Hero = HEROES[site.theme];

  return (
    <div className={cx('min-h-screen overflow-x-clip', style.page)} style={vars} data-theme={site.theme}>
      {top}
      {site.theme === 'summit' && <StickyBar details={details} registerHref={props.registerHref} />}
      <Hero {...props} hero={hero} extra={blocks.flatMap((b) => (b.type === 'media' ? [byId.get(b.mediaId)!] : []))} />
      {banner}
      <EventBody
        key={bodyKey}
        details={details}
        highlight={highlight}
        aside={aside}
        skin={style.skin}
        hidden={site.hidden}
        lead={!site.hidden.includes('gallery') && blocks.length > 0 ? <Gallery theme={site.theme} blocks={blocks} media={byId} skin={style.skin} /> : null}
      />
      {bottom}
    </div>
  );
}

// ── Media ───────────────────────────────────────────────────────────────────

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function MediaView({ m, className, background }: { m: PublicMedia; className?: string; background?: boolean }) {
  if (m.kind === 'video') {
    const auto = background && !reducedMotion();
    return (
      <video
        className={cx('object-cover', className)}
        src={m.url}
        poster={m.thumbUrl}
        muted
        loop
        playsInline
        autoPlay={auto}
        controls={!auto}
        preload="metadata"
        aria-label={m.altText || undefined}
      />
    );
  }
  return <img className={cx('object-cover', className)} src={m.url} alt={m.altText} loading="lazy" decoding="async" />;
}

// ── Heroes ──────────────────────────────────────────────────────────────────

type HeroProps = SitePageProps & { hero: PublicMedia | null; extra: PublicMedia[] };

function Chips({ liveLabel, registerHref, dark }: { liveLabel?: string; registerHref?: string | null; dark: boolean }) {
  if (!liveLabel && !registerHref) return null;
  const chip = cx('rounded-full px-3 py-1 text-xs font-semibold backdrop-blur', dark ? 'bg-white/15 hover:bg-white/25' : 'bg-black/5 hover:bg-black/10');
  return (
    <div className="flex flex-wrap items-center gap-2">
      {liveLabel && (
        <span className={cx(chip, 'inline-flex items-center gap-2')}>
          <span className="relative flex size-2">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75 motion-reduce:hidden" />
            <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
          </span>
          {liveLabel}
        </span>
      )}
      {registerHref && (
        <a href={registerHref} className={chip}>
          Register ↓
        </a>
      )}
    </div>
  );
}

function CtaButton({ href, className }: { href?: string | null; className?: string }) {
  if (!href) return null;
  return (
    <a
      href={href}
      className={cx('inline-flex items-center gap-2 px-5 py-3 text-sm font-bold transition-transform hover:-translate-y-0.5', className)}
      style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}
    >
      <Ticket className="size-4" aria-hidden /> Register
    </a>
  );
}

function ClassicHero({ details, hero, liveLabel, registerHref }: HeroProps) {
  const c = PALETTE_COLORS[details.invitation.palette];
  return (
    <header className="relative overflow-hidden" style={{ backgroundImage: `linear-gradient(135deg, ${c.bg} 0%, ${c.bg2} 100%)`, color: c.ink }}>
      <Sparkles color={c.accent} />
      <div className={cx('relative mx-auto grid max-w-5xl items-center gap-8 px-5 pt-10 pb-12 sm:px-8 sm:pt-14 sm:pb-16', hero && 'md:grid-cols-[1fr_380px]')}>
        <div>
          <Chips liveLabel={liveLabel} registerHref={registerHref} dark />
          <p className="mt-6 text-xs font-semibold tracking-[0.2em] uppercase" style={{ color: c.accent }}>
            {details.hostName || 'You’re invited'}
          </p>
          <h1 className="mt-2 font-display text-4xl leading-tight font-bold sm:text-5xl">{details.title}</h1>
          {details.tagline && (
            <p className="mt-3 max-w-2xl text-lg" style={{ color: c.muted }}>
              {details.tagline}
            </p>
          )}
          <HeroFacts details={details} accent={c.accent} />
        </div>
        {hero && <MediaView m={hero} background className="aspect-[4/3] w-full rotate-1 rounded-3xl shadow-2xl ring-4 ring-white/20" />}
      </div>
    </header>
  );
}

function PosterHero({ details, hero, extra, liveLabel, registerHref }: HeroProps) {
  const sticker = extra.find((m) => m.id !== hero?.id);
  const strip = `${details.title} ✦ ${formatRange(details.startsAt, details.endsAt)} ✦ `;
  return (
    <header className="relative overflow-hidden" style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}>
      <div className={cx('mx-auto grid max-w-5xl items-center gap-10 px-5 pt-10 pb-14 sm:px-8', hero && 'md:grid-cols-[1.2fr_1fr]')}>
        <div>
          <Chips liveLabel={liveLabel} registerHref={registerHref} dark={false} />
          <p className="mt-6 inline-block -rotate-2 bg-slate-950 px-3 py-1 text-xs font-black tracking-widest text-white uppercase">
            {details.hostName || 'You’re invited'}
          </p>
          <h1 className="mt-4 text-5xl leading-[0.9] font-black tracking-tight uppercase sm:text-7xl">{details.title}</h1>
          {details.tagline && <p className="mt-4 max-w-xl text-xl font-bold">{details.tagline}</p>}
          <div className="mt-6 flex flex-wrap gap-2 text-sm font-bold">
            <span className="inline-flex items-center gap-2 bg-slate-950 px-3 py-1.5 text-white">
              <CalendarDays className="size-4" aria-hidden /> {formatRange(details.startsAt, details.endsAt)}
            </span>
            {details.locations[0] && (
              <span className="inline-flex items-center gap-2 bg-white px-3 py-1.5 text-slate-950">
                <MapPin className="size-4" aria-hidden /> {details.locations[0].name}
              </span>
            )}
          </div>
        </div>
        {hero && (
          <div className="relative mx-auto w-full max-w-sm pb-10">
            <MediaView
              m={hero}
              background
              className={cx('w-full rotate-3 border-8 border-white shadow-[10px_10px_0_0_#0f172a]', hero.width > hero.height ? 'aspect-[4/3]' : 'aspect-[4/5]')}
            />
            {sticker && (
              <MediaView m={sticker} className="absolute -bottom-2 -left-6 aspect-square w-36 -rotate-6 border-[6px] border-white shadow-[6px_6px_0_0_#0f172a]" />
            )}
          </div>
        )}
      </div>
      <div className="overflow-hidden border-y-2 border-slate-950 bg-slate-950 py-2 text-sm font-black tracking-widest whitespace-nowrap text-white uppercase" aria-hidden>
        <div className="cue-marquee inline-block">{strip.repeat(8)}</div>
      </div>
    </header>
  );
}

function SummitHero({ details, hero, liveLabel, registerHref }: HeroProps) {
  return (
    <header className="border-b border-slate-200 bg-gradient-to-b from-slate-50 to-white">
      <div className={cx('mx-auto grid max-w-5xl items-center gap-10 px-5 py-12 sm:px-8 sm:py-16', hero && 'md:grid-cols-2')}>
        <div>
          <Chips liveLabel={liveLabel} dark={false} />
          <p className="mt-6 text-sm font-semibold" style={{ color: 'var(--accent)' }}>
            {details.hostName || 'You’re invited'}
          </p>
          <h1 className="mt-2 text-4xl leading-tight font-semibold tracking-tight text-slate-900 sm:text-5xl">{details.title}</h1>
          {details.tagline && <p className="mt-4 max-w-xl text-lg text-slate-600">{details.tagline}</p>}
          <HeroFacts details={details} accent="var(--accent)" className="text-slate-700" />
          <div className="mt-8 flex flex-wrap gap-3">
            <CtaButton href={registerHref} className="rounded-lg" />
            <a href="#schedule-heading" className="inline-flex items-center rounded-lg border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              See schedule
            </a>
          </div>
        </div>
        {hero && (
          <div className="relative">
            <div className="absolute -right-3 -bottom-3 size-full rounded-2xl" style={{ background: 'var(--accent)', opacity: 0.25 }} aria-hidden />
            <MediaView m={hero} background className="relative aspect-[4/3] w-full rounded-2xl shadow-lg" />
          </div>
        )}
      </div>
    </header>
  );
}

function StickyBar({ details, registerHref }: { details: EventDetails; registerHref?: string | null }) {
  return (
    <div className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-5xl items-center gap-3 px-5 py-2 sm:px-8">
        <span className="size-2.5 shrink-0 rounded-full" style={{ background: 'var(--accent)' }} aria-hidden />
        <p className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-900">
          {details.title} <span className="font-normal text-slate-500">· {formatRange(details.startsAt, details.endsAt)}</span>
        </p>
        <CtaButton href={registerHref} className="rounded-lg !px-3 !py-1.5 !text-xs" />
      </div>
    </div>
  );
}

function NightHero({ details, hero, liveLabel, registerHref }: HeroProps) {
  return (
    <header className="relative flex min-h-[70vh] items-end overflow-hidden bg-slate-950 text-white">
      {hero ? (
        <MediaView m={hero} background className="absolute inset-0 size-full opacity-70" />
      ) : (
        <div className="absolute inset-0" style={{ background: 'radial-gradient(circle at 70% 20%, var(--accent), transparent 55%)', opacity: 0.45 }} aria-hidden />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/50 to-slate-950/10" aria-hidden />
      <div className="relative mx-auto w-full max-w-5xl px-5 pt-24 pb-12 sm:px-8">
        <Chips liveLabel={liveLabel} registerHref={registerHref} dark />
        <p className="mt-6 text-xs font-bold tracking-[0.3em] uppercase [text-shadow:0_0_12px_var(--accent)]" style={{ color: 'var(--accent)' }}>
          {details.hostName || 'Tonight'}
        </p>
        <h1 className="mt-3 max-w-3xl text-5xl leading-[0.95] font-black tracking-tight [text-shadow:0_0_32px_var(--accent)] sm:text-7xl">{details.title}</h1>
        {details.tagline && <p className="mt-4 max-w-xl text-lg text-slate-200">{details.tagline}</p>}
        <HeroFacts details={details} accent="var(--accent)" className="text-slate-100" />
        <CtaButton href={registerHref} className="mt-8 rounded-full shadow-[0_0_28px_var(--accent)]" />
      </div>
    </header>
  );
}

function EditorialHero({ details, hero, liveLabel, registerHref }: HeroProps) {
  return (
    <header className="text-stone-900">
      <div className="mx-auto max-w-4xl px-5 pt-10 text-center sm:px-8">
        <div className="flex justify-center">
          <Chips liveLabel={liveLabel} registerHref={registerHref} dark={false} />
        </div>
        <p className="mt-10 text-xs tracking-[0.35em] text-stone-500 uppercase">{details.hostName || 'You’re invited'}</p>
        <h1 className="mt-4 font-display text-5xl leading-tight font-normal italic sm:text-7xl">{details.title}</h1>
        <div className="mx-auto mt-6 h-px w-24" style={{ background: 'var(--accent)' }} aria-hidden />
        {details.tagline && <p className="mx-auto mt-6 max-w-2xl font-display text-xl text-stone-600">{details.tagline}</p>}
        <HeroFacts details={details} accent="var(--accent)" className="justify-center text-xs tracking-widest text-stone-600 uppercase" />
      </div>
      {hero && (
        <figure className="mx-auto mt-10 max-w-5xl px-5 sm:px-8">
          <MediaView m={hero} background className="aspect-[16/9] w-full sm:aspect-[21/9]" />
          {hero.altText && <figcaption className="mt-2 text-center font-display text-sm text-stone-500 italic">{hero.altText}</figcaption>}
        </figure>
      )}
    </header>
  );
}

const HEROES: Record<Theme, (p: HeroProps) => ReactNode> = {
  classic: ClassicHero,
  poster: PosterHero,
  summit: SummitHero,
  night: NightHero,
  editorial: EditorialHero,
};

// ── Gallery: photos and prompt cards, Hinge style ───────────────────────────

function Gallery({ theme, blocks, media, skin }: { theme: Theme; blocks: SiteBlock[]; media: Map<string, PublicMedia>; skin: Skin }) {
  const layout = {
    classic: 'mx-auto max-w-md space-y-5',
    night: 'mx-auto max-w-md space-y-5',
    poster: 'grid items-start gap-6 sm:grid-cols-2',
    summit: 'grid items-start gap-4 sm:grid-cols-2',
    editorial: 'gap-5 sm:columns-2 [&>*]:mb-5 [&>*]:break-inside-avoid',
  }[theme];
  const heading = { classic: 'Moments', night: 'The vibe', poster: 'Get hyped', summit: 'Highlights', editorial: 'In pictures' }[theme];

  return (
    <section aria-labelledby="gallery-heading">
      <h2 id="gallery-heading" className={cx('mb-4', skin.heading)}>
        {heading}
      </h2>
      <div className={layout}>
        {blocks.map((b, i) =>
          b.type === 'media' ? (
            <MediaTile key={`m-${b.mediaId}`} theme={theme} m={media.get(b.mediaId)!} caption={b.caption} index={i} />
          ) : (
            <PromptCard key={`p-${i}`} theme={theme} label={b.label} text={b.text} index={i} />
          ),
        )}
      </div>
    </section>
  );
}

function MediaTile({ theme, m, caption, index }: { theme: Theme; m: PublicMedia; caption: string; index: number }) {
  const tilt = index % 2 === 0 ? '-rotate-1' : 'rotate-1';
  const frame = {
    classic: 'rounded-3xl overflow-hidden shadow-sm ring-1 ring-slate-200',
    night: 'rounded-3xl overflow-hidden ring-1 ring-white/10',
    poster: `${tilt} border-[6px] border-white shadow-[6px_6px_0_0_#0f172a]`,
    summit: 'rounded-lg overflow-hidden border border-slate-200',
    editorial: '',
  }[theme];
  const portrait = m.height > m.width;
  return (
    <figure className={frame}>
      <MediaView m={m} className={cx('w-full', theme === 'classic' || theme === 'night' ? (portrait ? 'aspect-[4/5]' : 'aspect-[4/3]') : 'h-auto')} />
      {caption && (
        <figcaption
          className={cx(
            'px-4 py-3 text-sm',
            theme === 'night' && 'bg-white/[0.04] text-slate-300',
            theme === 'poster' && 'bg-white font-bold text-slate-950',
            theme === 'editorial' && 'px-0 font-display text-stone-500 italic',
            (theme === 'classic' || theme === 'summit') && 'bg-white text-slate-600',
          )}
        >
          {caption}
        </figcaption>
      )}
    </figure>
  );
}

function PromptCard({ theme, label, text, index }: { theme: Theme; label: string; text: string; index: number }) {
  const box = {
    classic: 'rounded-3xl bg-white p-6 ring-1 ring-slate-200',
    night: 'rounded-3xl border border-[var(--accent)]/60 bg-white/[0.03] p-6 shadow-[0_0_24px_-8px_var(--accent)]',
    poster: `${index % 2 ? 'rotate-1' : '-rotate-1'} border-2 border-slate-950 p-6 shadow-[6px_6px_0_0_#0f172a]`,
    summit: 'rounded-lg border border-slate-200 bg-slate-50 p-5',
    editorial: 'border-y border-stone-300 py-6 text-center',
  }[theme];
  const posterFill = theme === 'poster' ? { background: 'var(--accent)', color: 'var(--accent-ink)' } : undefined;
  return (
    <div className={box} style={posterFill}>
      <p
        className={cx('text-xs font-bold tracking-wider uppercase', theme === 'editorial' && 'tracking-[0.3em] text-stone-500')}
        style={theme === 'poster' || theme === 'editorial' ? undefined : { color: 'var(--accent)' }}
      >
        {label}
      </p>
      <p
        className={cx(
          'mt-2 leading-snug',
          theme === 'editorial' ? 'font-display text-2xl italic' : 'text-xl font-semibold',
          theme === 'night' ? 'text-white' : theme === 'poster' ? '' : theme === 'editorial' ? 'text-stone-900' : 'text-slate-900',
        )}
      >
        {text}
      </p>
    </div>
  );
}

// ── Theme picker thumbnail ──────────────────────────────────────────────────

export function ThemeThumb({ theme, accent }: { theme: Theme; accent: string }) {
  const bar = (w: string, c: string) => <div className="h-1.5 rounded-full" style={{ width: w, background: c }} />;
  const s = { '--accent': accent } as CSSProperties;
  const inner: Record<Theme, ReactNode> = {
    classic: (
      <div className="flex h-full flex-col gap-1 bg-gradient-to-br from-[#0f2a4a] to-[#1f5c8f] p-2">
        {bar('40%', accent)}
        {bar('75%', '#fff')}
        <div className="mt-auto grid grid-cols-2 gap-1">
          <div className="h-4 rounded bg-white/90" />
          <div className="h-4 rounded bg-white/90" />
        </div>
      </div>
    ),
    poster: (
      <div className="flex h-full gap-1 p-2" style={{ background: accent }}>
        <div className="flex flex-1 flex-col gap-1">
          <div className="h-3 w-full bg-slate-950" />
          <div className="h-3 w-4/5 bg-slate-950" />
        </div>
        <div className="h-10 w-8 rotate-6 border-2 border-white bg-slate-300" />
      </div>
    ),
    summit: (
      <div className="flex h-full flex-col gap-1 bg-white p-2">
        <div className="h-1.5 w-full bg-slate-100" />
        <div className="flex gap-1">
          <div className="flex-1 space-y-1">
            {bar('60%', '#0f172a')}
            <div className="h-2 w-6 rounded-sm" style={{ background: accent }} />
          </div>
          <div className="h-7 w-9 rounded bg-slate-200" />
        </div>
        <div className="mt-auto flex gap-1">
          {['#2563eb', '#db2777', '#059669'].map((c) => (
            <div key={c} className="h-2 flex-1 rounded-sm" style={{ background: c }} />
          ))}
        </div>
      </div>
    ),
    night: (
      <div className="flex h-full flex-col justify-end gap-1 bg-slate-950 p-2" style={{ backgroundImage: `radial-gradient(circle at 70% 20%, ${accent}88, transparent 60%)` }}>
        <div className="h-3 w-3/4 rounded-sm bg-white" style={{ boxShadow: `0 0 10px ${accent}` }} />
        {bar('35%', accent)}
      </div>
    ),
    editorial: (
      <div className="flex h-full flex-col items-center gap-1 bg-[#faf7f2] p-2">
        <div className="h-2.5 w-2/3 rounded-sm bg-stone-800" />
        <div className="h-px w-6" style={{ background: accent }} />
        <div className="mt-auto h-5 w-full bg-stone-300" />
      </div>
    ),
  };
  return (
    <div className="h-16 overflow-hidden rounded-lg ring-1 ring-slate-200" style={s} aria-hidden>
      {inner[theme]}
    </div>
  );
}

