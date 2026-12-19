/**
 * The themed event page: a hero built from the organizer's photos or video, a Hinge-style
 * gallery mixing pictures with short prompt cards, then the schedule, venues and notes.
 * Used by the public guest page and the organizer's preview.
 */
import {
  type EventDetails,
  formatRange,
  nowLocal,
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
import { CustomHeader } from './CustomHeader';
import { CUSTOM_STYLE, inkOn, THEME_STYLES } from './themes';

export interface SitePageProps {
  details: EventDetails;
  site: SiteDesign;
  media: PublicMedia[];
  highlight?: Highlight;
  /** The registration ticket, below the details. */
  ticket?: ReactNode;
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
  const { details, site, media, highlight, ticket, top, banner, bottom, bodyKey } = props;
  const byId = new Map(media.map((m) => [m.id, m]));
  const art = site.custom?.on ? byId.get(site.custom.artMediaId) : undefined;
  const custom = art && site.custom;
  // The gallery keeps the calm Classic frames under an imported header.
  const theme = custom ? 'classic' : site.theme;
  const style = custom ? CUSTOM_STYLE : THEME_STYLES[theme];
  const accent = custom ? custom.colors.accent : site.accent;
  const hero = (site.heroMediaId && byId.get(site.heroMediaId)) || null;
  const blocks = site.blocks.filter((b) => b.type === 'prompt' || byId.has(b.mediaId));
  const palette = PALETTE_COLORS[details.invitation.palette];
  const vars = {
    '--accent': accent,
    '--accent-ink': inkOn(accent),
    '--pal-bg': palette.bg,
    '--pal-bg2': palette.bg2,
    '--pal-ink': palette.ink,
    '--pal-accent': palette.accent,
    ...(custom && { '--page': custom.colors.page, '--card': custom.colors.card, '--ink': custom.colors.text }),
  } as CSSProperties;
  const Hero = HEROES[theme];

  return (
    <div className={cx('min-h-[calc(var(--site-vh,1vh)*100)] overflow-x-clip', style.page)} style={vars} data-theme={custom ? 'custom' : theme}>
      {top}
      {theme === 'summit' && <StickyBar details={details} registerHref={props.registerHref} />}
      {custom ? (
        <CustomHeader design={custom} artUrl={art.url} details={details} registerHref={props.registerHref} />
      ) : (
        <Hero {...props} hero={hero} extra={blocks.flatMap((b) => (b.type === 'media' ? [byId.get(b.mediaId)!] : []))} />
      )}
      {banner}
      <EventBody
        key={bodyKey}
        details={details}
        highlight={highlight}
        skin={style.skin}
        hidden={site.hidden}
        lead={!site.hidden.includes('gallery') && blocks.length > 0 ? <Gallery theme={theme} blocks={blocks} media={byId} skin={style.skin} /> : null}
      />
      {ticket && <div className="mx-auto max-w-5xl px-5 pb-14 sm:px-8">{ticket}</div>}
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

function Chips({ liveLabel, dark }: { liveLabel?: string; dark: boolean }) {
  if (!liveLabel) return null;
  const chip = cx('rounded-full px-3 py-1 text-xs font-semibold backdrop-blur', dark ? 'bg-white/15' : 'bg-black/5');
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
    </div>
  );
}

function CtaButton({ href, className, style }: { href?: string | null; className?: string; style?: CSSProperties }) {
  if (!href) return null;
  return (
    <a
      href={href}
      className={cx('inline-flex items-center gap-2 px-5 py-3 text-sm font-bold transition-transform hover:-translate-y-0.5', className)}
      style={{ background: 'var(--accent)', color: 'var(--accent-ink)', ...style }}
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
          <Chips liveLabel={liveLabel} dark />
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
          <CtaButton href={registerHref} className="mt-7 rounded-full" style={{ background: c.accent, color: c.bg }} />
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
          <Chips liveLabel={liveLabel} dark={false} />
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
          <CtaButton href={registerHref} className="mt-7 border-2 border-slate-950 shadow-[4px_4px_0_0_#0f172a]" style={{ background: '#fff', color: '#020617' }} />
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

function SummitHero({ details, site, hero, liveLabel, registerHref }: HeroProps) {
  const hasSchedule = details.sessions.length > 0 && !site.hidden.includes('schedule');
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
            {hasSchedule && (
              <a href="#schedule-heading" className="inline-flex items-center rounded-lg border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                See schedule
              </a>
            )}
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

/** "Tonight" is only true on the day itself, where the event is. */
function nightLabel({ startsAt, endsAt, timezone }: EventDetails): string {
  const now = nowLocal(timezone);
  if (now.slice(0, 10) !== startsAt.slice(0, 10) || now > endsAt) return 'You’re invited';
  return startsAt.slice(11) >= '17:00' ? 'Tonight' : 'Today';
}

function NightHero({ details, hero, liveLabel, registerHref }: HeroProps) {
  return (
    <header
      className={cx(
        'relative flex items-end overflow-hidden bg-slate-950 text-white',
        // Without a photo there is nothing to show above the title, so don't leave a tall gap.
        hero && 'min-h-[calc(var(--site-vh,1vh)*70)]',
      )}
    >
      {hero ? (
        <MediaView m={hero} background className="absolute inset-0 size-full opacity-70" />
      ) : (
        <div className="absolute inset-0" style={{ background: 'radial-gradient(circle at 70% 20%, var(--accent), transparent 55%)', opacity: 0.45 }} aria-hidden />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/50 to-slate-950/10" aria-hidden />
      <div className="relative mx-auto w-full max-w-5xl px-5 pt-24 pb-12 sm:px-8">
        <Chips liveLabel={liveLabel} dark />
        <p className="mt-6 text-xs font-bold tracking-[0.3em] uppercase [text-shadow:0_0_12px_var(--accent)]" style={{ color: 'var(--accent)' }}>
          {details.hostName || nightLabel(details)}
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
          <Chips liveLabel={liveLabel} dark={false} />
        </div>
        <p className="mt-10 text-xs tracking-[0.35em] text-stone-500 uppercase">{details.hostName || 'You’re invited'}</p>
        <h1 className="mt-4 font-display text-5xl leading-tight font-normal italic sm:text-7xl">{details.title}</h1>
        <div className="mx-auto mt-6 h-px w-24" style={{ background: 'var(--accent)' }} aria-hidden />
        {details.tagline && <p className="mx-auto mt-6 max-w-2xl font-display text-xl text-stone-600">{details.tagline}</p>}
        <HeroFacts details={details} accent="var(--accent)" className="justify-center text-xs tracking-widest text-stone-600 uppercase" />
        <CtaButton href={registerHref} className="mt-8" />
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
  const ink = inkOn(accent);
  const line = (className: string, style?: CSSProperties) => <div className={className} style={style} aria-hidden />;
  const inner: Record<Theme, ReactNode> = {
    classic: (
      <div className="relative h-full overflow-hidden bg-[#102b4d] text-white" aria-hidden>
        <img src="/landing/sunset.webp" alt="" aria-hidden className="absolute inset-y-0 right-0 h-full w-[44%] object-cover opacity-90" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#102b4d] via-[#102b4d]/90 to-transparent" aria-hidden />
        <div className="relative flex h-full w-[68%] flex-col justify-center gap-1.5 px-2.5">
          {line("h-px w-7", { background: accent })}
          <div className="font-serif text-[11px] leading-none tracking-tight">An evening<br />to remember</div>
          {line("h-px w-10 bg-white/50")}
          <div className="text-[5px] tracking-[0.2em] text-white/70 uppercase">Saturday · 7 PM</div>
        </div>
      </div>
    ),
    poster: (
      <div className="relative h-full overflow-hidden p-2" style={{ background: accent, color: ink }} aria-hidden>
        <img src="/landing/disco.webp" alt="" aria-hidden className="absolute right-1 bottom-0 h-[92%] w-[38%] rotate-3 object-cover" />
        <div className="absolute inset-0 bg-gradient-to-r from-[var(--thumb-accent)] via-[var(--thumb-accent)]/90 to-transparent" aria-hidden />
        <div className="relative flex h-full w-[68%] flex-col justify-center">
          <div className="mb-1 w-fit bg-slate-950 px-1 py-0.5 text-[5px] font-black tracking-[0.16em] text-white uppercase">Live event</div>
          <div className="text-[15px] leading-[0.78] font-black tracking-[-0.06em] uppercase">Make<br />some<br />noise</div>
        </div>
      </div>
    ),
    summit: (
      <div className="relative h-full overflow-hidden bg-white text-slate-950" aria-hidden>
        <img src="/landing/summit.webp" alt="" aria-hidden className="absolute right-0 bottom-0 h-[82%] w-[39%] object-cover" />
        <div className="relative flex h-full w-[67%] flex-col justify-center px-2.5">
          <div className="mb-1 text-[5px] font-semibold tracking-[0.18em] text-slate-500 uppercase">Huddle presents</div>
          <div className="text-[12px] leading-[0.9] font-semibold tracking-tight">Designing<br />what’s next</div>
          {line("mt-1.5 h-0.5 w-6 rounded-full", { background: accent })}
          <div className="mt-1 text-[5px] text-slate-500">May 24 · Conference Hall</div>
        </div>
      </div>
    ),
    night: (
      <div className="relative h-full overflow-hidden bg-[#071329] text-white" aria-hidden>
        <img src="/landing/night.webp" alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover opacity-80" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#071329] via-[#071329]/30 to-transparent" aria-hidden />
        <div className="relative flex h-full flex-col justify-end p-2.5">
          <div className="text-[5px] font-bold tracking-[0.22em] text-white/65 uppercase">One night only</div>
          <div className="text-[14px] leading-[0.82] font-black tracking-tight uppercase" style={{ textShadow: `0 0 9px ${accent}` }}>After<br />dark</div>
          {line("mt-1 h-0.5 w-7", { background: accent })}
        </div>
      </div>
    ),
    editorial: (
      <div className="relative h-full overflow-hidden bg-[#faf7f2] text-stone-900" aria-hidden>
        <img src="/landing/editorial.webp" alt="" aria-hidden className="absolute right-0 bottom-0 h-full w-[38%] object-cover" />
        <div className="relative flex h-full w-[68%] flex-col justify-center px-2.5">
          <div className="text-[5px] tracking-[0.24em] text-stone-500 uppercase">An invitation</div>
          <div className="font-display text-[15px] leading-[0.86] italic">A beautiful<br />gathering</div>
          {line("mt-1.5 h-px w-8", { background: accent })}
          <div className="mt-1 text-[5px] text-stone-500">June 08 · 2025</div>
        </div>
      </div>
    ),
  };
  return (
    <div className="h-16 w-full min-w-0 overflow-hidden rounded-lg ring-1 ring-slate-200" style={{ '--thumb-accent': accent } as CSSProperties} aria-hidden>
      {inner[theme]}
    </div>
  );
}

