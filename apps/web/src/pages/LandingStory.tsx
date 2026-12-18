import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowRight, Check, RotateCcw, Star } from 'lucide-react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ThemeShowcase } from './ThemeShowcase';
import './landing-story.css';

gsap.registerPlugin(ScrollTrigger);

const QUESTIONS = [
  [
    'What is Huddle?',
    'A shared event page for the details guests and crews need, with an AI assistant to help you create and update it.',
  ],
  [
    'What happens when plans change?',
    'Update the event once. The same guest link shows the latest details, and you can send a clear update to everyone.',
  ],
  ['Do guests need an account?', 'No. Guests open the shared link to see the event details and respond.'],
  [
    'Can I use my own photos and videos?',
    'Yes. Add event photos and video clips to the page, then arrange them alongside the details guests need.',
  ],
];

export function LandingStory({ onStart }: { onStart: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const [demoState, setDemoState] = useState<'plan' | 'moved' | 'acknowledged'>('plan');
  const indoors = demoState !== 'plan';

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const mm = gsap.matchMedia(el);
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      const ctx = gsap.context(() => {
        gsap.utils.toArray<HTMLElement>('[data-reveal]').forEach((node) => {
          gsap.fromTo(
            node,
            { y: 40, opacity: 0, clipPath: 'inset(0 0 14% 0)' },
            {
              y: 0,
              opacity: 1,
              clipPath: 'inset(0 0 0% 0)',
              duration: 0.8,
              ease: 'power3.out',
              clearProps: 'clipPath,transform,opacity',
              scrollTrigger: { trigger: node, start: 'top 88%', once: true },
            },
          );
        });
        const words = gsap.utils.toArray<HTMLElement>('.ls-word:not(.ls-strip .ls-word)');
        gsap.from(words, {
          opacity: 0.3,
          stagger: 0.16,
          ease: 'none',
          scrollTrigger: { trigger: '.ls-statement', start: 'top 78%', end: 'bottom 35%', scrub: true },
        });
        gsap.fromTo(
          '.ls-strip',
          { clipPath: 'inset(0 100% 0 0)' },
          {
            clipPath: 'inset(0 0% 0 0)',
            ease: 'none',
            scrollTrigger: { trigger: '.ls-statement', start: 'top 70%', end: 'center 40%', scrub: true },
          },
        );
        gsap.to('.ls-story', {
          backgroundColor: '#48203f',
          ease: 'none',
          scrollTrigger: { trigger: '.ls-story', start: 'top bottom', end: 'bottom top', scrub: 1 },
        });
        gsap.to('.ls-sunset', {
          yPercent: 4,
          ease: 'none',
          scrollTrigger: { trigger: '.ls-demo', start: 'top bottom', end: 'bottom top', scrub: 1 },
        });
      }, el);
      return () => ctx.revert();
    });
    return () => mm.revert();
  }, []);

  return (
    <div className="landing-story" ref={root}>
      <section className="ls-story" id="how-it-works" aria-labelledby="ls-story-title">
        <div className="ls-story-inner">
          <p className="ls-kicker" data-reveal>
            01 / HOW IT WORKS
          </p>
          <h2 id="ls-story-title" className="ls-statement" data-reveal>
            <span className="ls-word">Describe</span> <span className="ls-word">your</span>{' '}
            <span className="ls-word ls-underlined">event.</span>
            <br />
            <span className="ls-strip">
              <span>Share the invite.</span>
            </span>
            <br />
            <span className="ls-word">Keep</span> <span className="ls-word">guests</span>{' '}
            <em>
              <span className="ls-word">updated.</span>
            </em>
          </h2>
          <div className="ls-story-bottom" data-reveal>
            <p>
              Tell Huddle the time, place and lineup. Review the AI draft, publish your page and collect RSVPs. If plans
              change, send one update and see who’s confirmed.
            </p>
            <a href="#see-it" className="ls-scroll-link">
              TRY A VENUE CHANGE <ArrowDown aria-hidden="true" />
            </a>
          </div>
        </div>
        <span className="ls-orbit ls-orbit-one" aria-hidden="true">
          ✳
        </span>
        <span className="ls-orbit ls-orbit-two" aria-hidden="true">
          ✳
        </span>
      </section>

      <section className="ls-demo" id="see-it" aria-labelledby="ls-demo-title">
        <div className="ls-demo-head" data-reveal>
          <div>
            <p className="ls-kicker">02 / THE GUEST VIEW</p>
            <h2 id="ls-demo-title">
              See it in
              <br />
              <span>action.</span>
            </h2>
          </div>
          <p className="ls-sample-label">
            <Star aria-hidden="true" /> SAMPLE EVENT
            <br />
            <small>Nothing here is live.</small>
          </p>
        </div>
        <div className="ls-demo-grid">
          <article className="ls-pass-wrap" data-reveal aria-label="Sample Frostlight Festival event pass">
            <div className="ls-pass">
              <div className="ls-pass-photo">
                <img
                  className="ls-sunset"
                  src="/landing/sunset.webp"
                  alt="Festival crowd watching a sunset performance"
                />
                <div className="ls-pass-photo-shade" />
                <span className="ls-pass-mark">
                  <Star fill="currentColor" aria-hidden="true" /> FROSTLIGHT / 26
                </span>
                <h3>
                  Frostlight
                  <br />
                  Festival
                </h3>
              </div>
              <div className="ls-pass-info">
                <div>
                  <span className="ls-pass-label">TONIGHT · 7:00 PM</span>
                  <strong>Harmonix</strong>
                  <span className="ls-pass-venue">
                    {indoors ? 'Hall B · East entrance' : 'Central Lawn · Main stage'}
                  </span>
                </div>
                <div className="ls-barcode" aria-label="Decorative sample barcode">
                  <i />
                  <i />
                  <i />
                  <i />
                  <i />
                  <i />
                  <i />
                  <i />
                  <i />
                  <i />
                  <i />
                  <i />
                  <i />
                  <i />
                </div>
              </div>
              <span className="ls-perf ls-perf-left" aria-hidden="true" />
              <span className="ls-perf ls-perf-right" aria-hidden="true" />
              <div className="ls-pass-foot">
                <span>GUEST PASS</span>
                <span>/campus/frostlight</span>
              </div>
            </div>
            <p className="ls-caption">A guest pass, ready to share.</p>
          </article>

          <div className="ls-demo-copy" data-reveal>
            <p className="ls-kicker">THE PLAN CHANGES AT 6:12 PM</p>
            <h3>
              Same night.
              <br />
              New room.
            </h3>
            <div className="ls-update-card" aria-live="polite">
              <div className="ls-update-icon">
                {indoors ? <Check aria-hidden="true" /> : <ArrowRight aria-hidden="true" />}
              </div>
              <div>
                <span className="ls-update-label">
                  {demoState === 'plan'
                    ? 'WEATHER UPDATE'
                    : demoState === 'moved'
                      ? 'VENUE UPDATED'
                      : 'UPDATE CONFIRMED'}
                </span>
                <p>
                  {demoState === 'plan'
                    ? 'Rain is on the way. Hall B is available, with step-free access through the East entrance.'
                    : demoState === 'moved'
                      ? 'Harmonix is now in Hall B. Step-free access is through the East entrance.'
                      : 'Got it. Harmonix is now in Hall B. Step-free access is at the East entrance.'}
                </p>
                {demoState === 'acknowledged' && <strong className="ls-ack">✓ CONFIRMED</strong>}
              </div>
            </div>
            <button
              className="ls-demo-button"
              type="button"
              onClick={() =>
                setDemoState((value) => (value === 'plan' ? 'moved' : value === 'moved' ? 'acknowledged' : 'plan'))
              }
            >
              {demoState === 'plan' ? (
                <>
                  Move the show indoors <ArrowRight aria-hidden="true" />
                </>
              ) : demoState === 'moved' ? (
                <>
                  Got it <Check aria-hidden="true" />
                </>
              ) : (
                <>
                  Replay the update <RotateCcw aria-hidden="true" />
                </>
              )}
            </button>
            <div className="ls-link-proof">
              <span className="ls-link-dot" />
              <span>THE LINK STAYS THE SAME</span>
              <code>/campus/frostlight</code>
            </div>
          </div>
        </div>
      </section>

      <ThemeShowcase />

      <section className="ls-faq" id="faq" aria-labelledby="ls-faq-title">
        <div className="ls-faq-top" data-reveal>
          <p className="ls-kicker">04 / GOOD TO KNOW</p>
          <h2 id="ls-faq-title">
            Common
            <br />
            <span>questions.</span>
          </h2>
        </div>
        <div className="ls-questions" data-reveal>
          {QUESTIONS.map(([q, a], i) => (
            <details key={q} className="ls-question">
              <summary>
                <span className="ls-question-num">0{i + 1}</span>
                {q}
                <span className="ls-plus" aria-hidden="true">
                  +
                </span>
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </section>

      <footer className="ls-footer">
        <div className="ls-footer-cta" data-reveal>
          <p className="ls-kicker">YOUR NEXT EVENT STARTS HERE</p>
          <h2>
            Big plans.
            <br />
            <span>One link.</span>
          </h2>
          <button type="button" onClick={onStart}>
            Create an event <ArrowRight aria-hidden="true" />
          </button>
          <img src="/landing/disco.webp" alt="" aria-hidden="true" />
        </div>
        <div className="ls-footer-base">
          <span>HUDDLE · WINTER HACKS 2026 · CHMOD 777</span>
          <span>BUILT ON AWS.</span>
          <a href="#top">BACK TO TOP ↑</a>
        </div>
      </footer>
    </div>
  );
}
