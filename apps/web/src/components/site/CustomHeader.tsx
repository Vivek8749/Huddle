/**
 * A page header designed in Canva or Figma. The artwork is a picture, and the event details on top
 * are live text placed where the design's markers were. Phones show the artwork with the details below it.
 */
import '@fontsource/anton/latin-400.css';
import '@fontsource-variable/dm-sans/index.css';
import { type CustomDesign, DESIGN_LAYOUT, type DesignSlot, type EventDetails, formatRange, type Slot } from '@huddle/contracts';
import { CalendarDays, MapPin } from 'lucide-react';
import { type CSSProperties, useMemo } from 'react';
import { textWidth, useFonts, wrapText } from '../../lib/text-fit';
import { inkOn } from './themes';

const FONTS: Record<Slot['font'], string> = {
  poster: 'Anton, Impact, sans-serif',
  serif: "Fraunces, Georgia, 'Times New Roman', serif",
  sans: "'DM Sans Variable', 'DM Sans', sans-serif",
};
const LOADED = ['400 100px Anton', "700 100px 'DM Sans Variable'", '700 100px Fraunces'];
const LINE: Record<Slot['font'], number> = { poster: 1.08, serif: 1.12, sans: 1.25 };
/** Header height as a share of its width. */
const RATIO = DESIGN_LAYOUT.headerHeight / DESIGN_LAYOUT.width;
const SMALLEST = 0.011;

export function slotTexts(details: EventDetails): Record<DesignSlot, string> {
  return {
    title: details.title,
    tagline: details.tagline,
    date: formatRange(details.startsAt, details.endsAt),
    venue: details.locations[0]?.name ?? '',
    host: details.hostName || 'You’re invited',
    register: 'Register',
  };
}

/** The largest size, up to the designed one, at which the text fits its place. */
function fitSize(text: string, slot: Slot): number {
  const width = (s: string) => textWidth(s, FONTS[slot.font], slot.weight);
  const longest = Math.max(...text.split(/\s+/).map(width), 0.1);
  const height = slot.h * RATIO;
  for (let size = slot.size; size > SMALLEST; size *= 0.96) {
    if (longest * size <= slot.w && wrapText(text, slot.w / size, width).length * size * LINE[slot.font] <= height * 1.02) return size;
  }
  return SMALLEST;
}

const type = (slot: Slot): CSSProperties => ({
  color: slot.color,
  fontFamily: FONTS[slot.font],
  fontWeight: slot.weight,
  lineHeight: LINE[slot.font],
  textTransform: slot.caps ? 'uppercase' : undefined,
});

interface Props {
  design: CustomDesign;
  artUrl: string;
  details: EventDetails;
  registerHref?: string | null;
}

export function CustomHeader(props: Props) {
  return (
    <header>
      <Designed {...props} />
      <Stacked {...props} />
    </header>
  );
}

function Designed({ design, artUrl, details, registerHref }: Props) {
  const ready = useFonts(LOADED);
  const texts = slotTexts(details);
  const { slots, colors } = design;
  const key = JSON.stringify([slots, texts]);
  const sizes = useMemo(
    () => Object.fromEntries(Object.entries(slots).map(([name, slot]) => [name, fitSize(slot.caps ? texts[name as DesignSlot].toUpperCase() : texts[name as DesignSlot], slot)])),
    // Measured again once the fonts arrive.
    [key, ready],
  );

  return (
    <div
      className="relative hidden w-full overflow-hidden [container-type:inline-size] md:block"
      style={{ aspectRatio: `1 / ${RATIO}`, background: colors.page }}
    >
      <img src={artUrl} alt="" className="absolute inset-0 size-full object-cover" />
      {(Object.entries(slots) as Array<[DesignSlot, Slot]>).map(([name, slot]) => {
        const Tag = name === 'title' ? 'h1' : 'p';
        const size = `${sizes[name]! * 100}cqw`;
        const place: CSSProperties = { left: `${slot.x * 100}%`, top: `${slot.y * 100}%`, width: `${slot.w * 100}%` };
        if (name === 'register') {
          if (!registerHref) return null;
          return (
            <p key={name} className="absolute" style={{ ...place, textAlign: slot.align }}>
              <a
                href={registerHref}
                className="inline-block rounded-full px-[1.5em] py-[.6em] transition-transform hover:-translate-y-0.5"
                style={{ ...type(slot), fontSize: size, background: colors.accent, color: inkOn(colors.accent), marginTop: '-.5em' }}
              >
                {texts.register}
              </a>
            </p>
          );
        }
        return texts[name] ? (
          <Tag key={name} className="absolute m-0 [overflow-wrap:anywhere] [text-wrap:wrap]" style={{ ...place, ...type(slot), fontSize: size, textAlign: slot.align }}>
            {texts[name]}
          </Tag>
        ) : null;
      })}
    </div>
  );
}

function Stacked({ design, artUrl, details, registerHref }: Props) {
  const { slots, colors } = design;
  const texts = slotTexts(details);
  const facts = [
    { icon: CalendarDays, text: texts.date },
    { icon: MapPin, text: texts.venue },
  ];
  return (
    <div className="md:hidden" style={{ background: colors.page, color: colors.text, fontFamily: FONTS.sans }}>
      <img src={artUrl} alt="" className="aspect-[16/9] w-full object-cover" />
      <div className="px-5 pt-6 pb-8">
        <p className="text-sm font-bold">{texts.host}</p>
        <h1
          className="mt-1 text-[clamp(2rem,11vw,3.5rem)] leading-[1.08] [overflow-wrap:anywhere]"
          style={{ ...type(slots.title), color: undefined, lineHeight: undefined }}
        >
          {texts.title}
        </h1>
        {texts.tagline && <p className="mt-3 text-lg leading-snug">{texts.tagline}</p>}
        <ul className="mt-4 space-y-1.5 text-sm font-semibold">
          {facts.map(
            ({ icon: Icon, text }) =>
              text && (
                <li key={text} className="flex gap-2">
                  <Icon className="mt-0.5 size-4 shrink-0" aria-hidden /> {text}
                </li>
              ),
          )}
        </ul>
        {registerHref && (
          <a href={registerHref} className="mt-5 inline-block rounded-full px-6 py-3 font-bold" style={{ background: colors.accent, color: inkOn(colors.accent) }}>
            {texts.register}
          </a>
        )}
      </div>
    </div>
  );
}
