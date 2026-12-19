/** Set up an organization by tapping cards. Each choice prints onto the pass beside the deck. */
import { OrgSlugSchema, type OrganizerOrgView, type Palette } from '@huddle/contracts';
import { ArrowLeft, ArrowRight, Check, Pencil, X } from 'lucide-react';
import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { brandVars, OrgLogo, PalettePicker } from '../../../../components/Brand';
import { Button, cx, ErrorNote, useToast } from '../../../../components/ui';
import { api, ApiError } from '../../../../lib/api';
import { loadConfig } from '../../../../lib/config';
import { useLoad } from '../../../../lib/hooks';
import { slugify } from '../../../../lib/links';
import { withoutScheme } from '../../../../lib/share';
import { EventPicker, usePersonalEvents } from '../PortalEvents';
import { ORG_KINDS, type OrgKind } from './kinds';

type Address = { state: 'idle' | 'checking' | 'free' } | { state: 'bad'; reason: string };

/** Says whether a portal address can be used, shortly after the organizer stops typing. */
function useAddressCheck(slug: string): Address {
  const [result, setResult] = useState<Address>({ state: 'idle' });
  useEffect(() => {
    if (!slug) return setResult({ state: 'idle' });
    const parsed = OrgSlugSchema.safeParse(slug);
    if (!parsed.success) return setResult({ state: 'bad', reason: parsed.error.issues[0]!.message });
    setResult({ state: 'checking' });
    let current = true;
    const timer = window.setTimeout(() => {
      api
        .publicOrg(slug)
        .then(() => current && setResult({ state: 'bad', reason: 'That address is taken' }))
        // Any other failure is left for the final step to report.
        .catch((err: unknown) => current && setResult({ state: err instanceof ApiError && err.status === 404 ? 'free' : 'idle' }));
    }, 350);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [slug]);
  return result;
}

export function CreateOrganization({ onReady, onBack }: { onReady: (view: OrganizerOrgView) => void; onBack: () => void }) {
  const toast = useToast();
  const { personal } = usePersonalEvents();
  const { data: config } = useLoad(loadConfig, []);
  const [step, setStep] = useState(0);
  const [kind, setKind] = useState<OrgKind | null>(null);
  const [name, setName] = useState('');
  const [ownSlug, setOwnSlug] = useState<string | null>(null);
  const [tagline, setTagline] = useState('');
  const [palette, setPalette] = useState<Palette>('frost');
  const [skipped, setSkipped] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const question = useRef<HTMLHeadingElement>(null);
  const slugInput = useRef<HTMLInputElement>(null);
  const moved = useRef(false);

  const slug = ownSlug ?? slugify(name);
  const address = useAddressCheck(slug);
  const chosen = personal.filter((e) => !skipped.includes(e.id)).map((e) => e.id);
  const ready = name.trim().length >= 2 && slug !== '' && address.state !== 'bad';
  const steps = ['Kind', 'Name', 'Look', ...(personal.length ? ['Events'] : [])];
  const questions = ['What kind of organization?', 'What’s it called?', 'Make it yours.', 'Bring your events along?'];
  const last = steps.length - 1;
  const ideas = (kind ?? ORG_KINDS[0]!).taglines;

  useEffect(() => {
    if (moved.current) question.current?.focus();
  }, [step]);

  const go = (next: number) => {
    moved.current = true;
    setStep(Math.min(last, Math.max(0, next)));
  };
  const onEnter = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && (step < last ? step !== 1 || ready : false)) go(step + 1);
  };

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const view = await api.createOrg({ name, slug, tagline, palette });
      // The organization exists now. If this part fails, its portal page offers the same events again.
      if (chosen.length) await api.addOrgEvents(chosen).catch(() => toast('Your events couldn’t be added yet. You can add them from the Portal page.', 'error'));
      onReady(view);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
      if (err instanceof ApiError && err.status === 409) go(1);
    }
  }

  return (
    <div className="event-deck wl-deck">
      <div className="deck-main">
        <ol className="deck-steps" aria-label="Steps">
          {steps.map((label, i) => (
            <li key={label}>
              <button type="button" aria-current={i === step ? 'step' : undefined} className={cx(i < step && 'is-done')} onClick={() => go(i)}>
                <span>{i + 1}</span>
                {label}
              </button>
            </li>
          ))}
        </ol>
        <div key={step} className="deck-card">
          <h2 ref={question} tabIndex={-1} className="wl-question">
            {questions[step]}
          </h2>

          {step === 0 && (
            <div className="deck-grid deck-kinds" role="group" aria-label="Kind of organization">
              {ORG_KINDS.map((k) => (
                <button
                  key={k.key}
                  type="button"
                  className="deck-kind"
                  aria-pressed={kind?.key === k.key}
                  onClick={() => {
                    setKind(k);
                    setPalette(k.palette);
                    go(1);
                  }}
                >
                  <img src={k.image} alt="" />
                  <span className="deck-kind-text">
                    <b>{k.name}</b>
                    <small>{k.tag}</small>
                  </span>
                </button>
              ))}
            </div>
          )}

          {step === 1 && (
            <div className="deck-stack">
              <input
                className="deck-headline"
                aria-label="Organization name"
                placeholder={kind?.placeholder ?? 'Type it here…'}
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={onEnter}
              />
              <div className="wl-address">
                <p id="address-label">Guests will find your events at</p>
                <div>
                  <span>{withoutScheme(config?.publicBaseUrl ?? '')}/</span>
                  <input
                    ref={slugInput}
                    aria-labelledby="address-label"
                    aria-describedby="address-status"
                    maxLength={40}
                    placeholder="your-address"
                    value={slug}
                    onChange={(e) => setOwnSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))}
                    onKeyDown={onEnter}
                  />
                  <button type="button" aria-label="Edit the address" onClick={() => slugInput.current?.select()}>
                    <Pencil aria-hidden />
                  </button>
                </div>
                <p id="address-status" role="status" className={cx(address.state === 'bad' && 'is-bad', address.state === 'free' && 'is-free')}>
                  {address.state === 'free' && (
                    <>
                      <Check aria-hidden /> It’s yours. This can’t be changed later, so links keep working.
                    </>
                  )}
                  {address.state === 'bad' && (
                    <>
                      <X aria-hidden /> {address.reason}
                    </>
                  )}
                  {address.state === 'checking' && 'Checking…'}
                </p>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="deck-stack">
              <PalettePicker value={palette} onChange={setPalette} />
              <input
                className="deck-headline deck-headline-sm"
                aria-label="Tagline"
                placeholder="Add a tagline, if you like…"
                maxLength={140}
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                onKeyDown={onEnter}
              />
              <div className="deck-chips" role="group" aria-label="Tagline ideas">
                {ideas.map((idea) => (
                  <button key={idea} type="button" className="deck-chip" aria-pressed={tagline === idea} onClick={() => setTagline(tagline === idea ? '' : idea)}>
                    {idea}
                  </button>
                ))}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="deck-stack">
              <p className="deck-hint">You made these before you had an organization. Guests see the live ones on your portal, and links you’ve shared keep working.</p>
              <EventPicker events={personal} skipped={skipped} onChange={setSkipped} />
            </div>
          )}
        </div>
        <div className="deck-nav">
          <button type="button" className="deck-back" onClick={() => (step === 0 ? onBack() : go(step - 1))}>
            <ArrowLeft aria-hidden /> Back
          </button>
          {step < last && (
            <button type="button" className="deck-next" onClick={() => go(step + 1)}>
              {step === 0 && !kind ? 'Skip' : 'Next'} <ArrowRight aria-hidden />
            </button>
          )}
        </div>
      </div>

      <aside className="wl-pass" style={brandVars(palette)} aria-label="Your organization so far">
        <div className="wl-pass-face">
          <i aria-hidden />
          <OrgLogo name={name || kind?.placeholder || 'Your club'} palette={palette} size="lg" />
          <p className={cx('wl-pass-name', !name.trim() && 'is-empty')}>{name.trim() || 'Your name here'}</p>
          {tagline && <p>{tagline}</p>}
          <p className="wl-pass-address">
            {withoutScheme(config?.publicBaseUrl ?? '')}/{slug || '…'}
          </p>
        </div>
        <div className="wl-pass-stub">
          <Button size="lg" className="org-main" busy={busy} disabled={!ready || address.state === 'checking'} onClick={() => void create()}>
            Create organization
          </Button>
          <p>
            {name.trim().length < 2
              ? 'Give it a name to continue.'
              : address.state === 'bad'
                ? 'Pick another address to continue.'
                : personal.length && chosen.length
                  ? `Brings ${chosen.length === 1 ? '1 event' : `${chosen.length} events`} along.`
                  : 'You can change everything but the address.'}
          </p>
          {error && <ErrorNote error={error} />}
        </div>
      </aside>
    </div>
  );
}
