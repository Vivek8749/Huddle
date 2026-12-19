/** The e-invitation at full size. Its headline and message are edited in place. */
import { type EventDetails, type Invitation, PALETTE_COLORS } from '@huddle/contracts';
import { Pencil } from 'lucide-react';
import { type CSSProperties, type KeyboardEvent, type Ref, useEffect, useRef, useState } from 'react';
import { CARD, HEADLINE_FONT, layoutCard, TEXT_FONT, type TextBlock } from '../../../../components/invitation/layout';
import { InvitationCard } from '../../../../components/InvitationCard';

type Field = 'headline' | 'message';
const LIMIT: Record<Field, number> = { headline: 120, message: 600 };

const percent = (value: number, of: number) => `${(value / of) * 100}%`;
/** Card units to a length that follows the card's width on screen. */
const onCard = (value: number) => `${(value / CARD.width) * 100}cqw`;

const place = (block: TextBlock): CSSProperties => ({
  left: percent(block.x, CARD.width),
  top: percent(block.y, CARD.height),
  width: percent(block.width, CARD.width),
  height: percent(Math.max(block.height, block.lineHeight), CARD.height),
});

export function CardEditor({
  details,
  invitation,
  url,
  onChange,
  ref,
}: {
  details: EventDetails;
  invitation: Invitation;
  url: string;
  onChange: (invitation: Invitation) => void;
  ref: Ref<SVGSVGElement>;
}) {
  const [editing, setEditing] = useState<Field | null>(null);
  const [text, setText] = useState('');
  const returnFocus = useRef<Field | null>(null);
  const buttons = useRef<Partial<Record<Field, HTMLButtonElement | null>>>({});
  const shown = editing ? { ...invitation, [editing]: text } : invitation;
  const layout = layoutCard(shown.headline, shown.message);

  useEffect(() => {
    if (editing || !returnFocus.current) return;
    buttons.current[returnFocus.current]?.focus();
    returnFocus.current = null;
  }, [editing]);

  function open(field: Field) {
    setText(invitation[field]);
    setEditing(field);
  }

  /** An empty text goes back to what it was. */
  function finish(save: boolean) {
    if (!editing) return;
    const value = text.trim().replace(/\n\s*\n\s*/g, '\n\n');
    if (save && value && value !== invitation[editing]) onChange({ ...invitation, [editing]: value });
    setEditing(null);
  }

  function onKeyDown(event: KeyboardEvent) {
    const done = event.key === 'Enter' && (editing === 'headline' || event.ctrlKey || event.metaKey);
    if (event.nativeEvent.isComposing || (!done && event.key !== 'Escape')) return;
    event.preventDefault();
    returnFocus.current = editing;
    finish(done);
  }

  return (
    <div className="invite-card" style={{ '--card-ink': PALETTE_COLORS[invitation.palette].ink } as CSSProperties}>
      <InvitationCard ref={ref} details={{ ...details, invitation: shown }} url={url} editing={editing} />
      {(['headline', 'message'] as const).map((field) =>
        editing === field ? (
          <textarea
            key={field}
            className="invite-text"
            style={{
              ...place(layout[field]),
              fontFamily: field === 'headline' ? HEADLINE_FONT : TEXT_FONT,
              fontWeight: field === 'headline' ? 400 : 500,
              textTransform: field === 'headline' ? 'uppercase' : undefined,
              fontSize: onCard(layout[field].size),
              lineHeight: onCard(layout[field].lineHeight),
            }}
            aria-label={field === 'headline' ? 'Headline' : 'Message'}
            maxLength={LIMIT[field]}
            value={text}
            autoFocus
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => setText(field === 'headline' ? event.target.value.replace(/\n/g, ' ') : event.target.value)}
            // The box grows with the text, but the browser still nudges it to show the whole caret.
            onScroll={(event) => {
              event.currentTarget.scrollTop = 0;
            }}
            onBlur={() => finish(true)}
            onKeyDown={onKeyDown}
          />
        ) : (
          <button
            key={field}
            ref={(node) => {
              buttons.current[field] = node;
            }}
            type="button"
            className="invite-hotspot"
            style={place(layout[field])}
            aria-label={`Edit ${field}`}
            onClick={() => open(field)}
          >
            <Pencil aria-hidden />
          </button>
        ),
      )}
      {editing && (
        <p className="invite-count" aria-hidden>
          {text.length} / {LIMIT[editing]}
        </p>
      )}
    </div>
  );
}
