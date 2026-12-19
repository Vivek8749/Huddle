import { useEffect, useLayoutEffect, useRef } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import '@fontsource/anton/latin-400.css';
import '@fontsource-variable/dm-sans/index.css';
import { useToast } from '../components/ui';
import { type AuthMode, signIn } from '../lib/auth';
import { LandingStory } from './LandingStory';
import './landing.css';

gsap.registerPlugin(ScrollTrigger);

export function Landing() {
  const pageRef = useRef<HTMLElement>(null);
  const toast = useToast();

  async function start(mode: AuthMode) {
    try {
      await signIn('/app', mode);
    } catch (error) {
      toast((error as Error).message || 'Could not start sign in. Please try again.', 'error');
    }
  }

  useLayoutEffect(() => {
    const root = pageRef.current;
    if (!root) return;

    const media = gsap.matchMedia();
    const context = gsap.context(() => {
      media.add('(prefers-reduced-motion: no-preference)', () => {
        const intro = gsap.timeline({ defaults: { ease: 'power3.out' } });
        intro
          .from('.huddle-landing__word-one', { yPercent: 115, duration: 0.9, ease: 'expo.out' }, 0.1)
          .from(
            '.huddle-landing__strip',
            { scaleX: 0, transformOrigin: 'left center', duration: 0.72, ease: 'power4.inOut' },
            0.4,
          )
          .from('.huddle-landing__word-two', { yPercent: 115, duration: 0.82, ease: 'expo.out' }, 0.48)
          .from(
            '.huddle-landing__copy, .huddle-landing__cta',
            { y: 18, autoAlpha: 0, duration: 0.58, stagger: 0.12, clearProps: 'transform,opacity,visibility' },
            0.78,
          )
          .from('.huddle-landing__nav', { y: -12, autoAlpha: 0, duration: 0.6 }, 0.15)
          .from(
            '.huddle-landing__ticket-art',
            { x: -90, y: 35, rotation: -23, scale: 0.76, autoAlpha: 0, duration: 1.05, ease: 'back.out(1.15)' },
            0.35,
          )
          .from(
            '.huddle-landing__disco-art',
            { x: 75, y: -40, rotation: 65, scale: 0.7, autoAlpha: 0, duration: 1.15, ease: 'back.out(1.3)' },
            0.28,
          );

        gsap.to('.huddle-landing__ticket-float', {
          y: -12,
          rotation: -3,
          duration: 3.8,
          ease: 'sine.inOut',
          yoyo: true,
          repeat: -1,
        });
        gsap.to('.huddle-landing__disco-float', {
          y: 13,
          rotation: -7,
          duration: 4.4,
          ease: 'sine.inOut',
          yoyo: true,
          repeat: -1,
        });
        gsap.to('.huddle-landing__backdrop', {
          yPercent: 7,
          scale: 1.08,
          ease: 'none',
          scrollTrigger: { trigger: '.huddle-landing__hero', start: 'top top', end: 'bottom top', scrub: 0.8 },
        });
        gsap.to('.huddle-landing__ticket', {
          x: -46,
          rotate: -8,
          ease: 'none',
          scrollTrigger: { trigger: '.huddle-landing__hero', start: 'top top', end: 'bottom top', scrub: 0.8 },
        });
        gsap.to('.huddle-landing__disco', {
          x: 42,
          rotate: 9,
          ease: 'none',
          scrollTrigger: { trigger: '.huddle-landing__hero', start: 'top top', end: 'bottom top', scrub: 0.8 },
        });
      });
    }, root);

    return () => {
      context.revert();
      media.revert();
    };
  }, []);

  useEffect(() => {
    const hash = window.location.hash.slice(1);
    if (!['how-it-works', 'themes', 'faq', 'see-it', 'top'].includes(hash)) return;

    let frame = 0;
    let active = true;
    void document.fonts.ready.then(() => {
      if (!active) return;
      ScrollTrigger.refresh();
      frame = window.requestAnimationFrame(() => {
        if (!active) return;
        document.getElementById(hash)?.scrollIntoView({ block: 'start' });
      });
    });

    return () => {
      active = false;
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <main className="huddle-landing" id="top" ref={pageRef}>
      <section className="huddle-landing__hero" aria-labelledby="landing-title">
        <div className="huddle-landing__backdrop" aria-hidden="true" />
        <header className="huddle-landing__nav">
          <a className="huddle-landing__brand" href="/" aria-label="Huddle home">
            <svg className="huddle-landing__brand-mark" viewBox="0 0 32 32" aria-hidden="true">
              <g transform="rotate(-13 16 16)">
                {Array.from({ length: 10 }, (_, index) => (
                  <rect
                    key={index}
                    x="14.2"
                    y="1.2"
                    width="3.6"
                    height="9"
                    rx="1.8"
                    fill="currentColor"
                    transform={`rotate(${index * 36} 16 16)`}
                  />
                ))}
              </g>
            </svg>
            <span>Huddle</span>
          </a>
          <nav className="huddle-landing__links" aria-label="Main navigation">
            <a href="#how-it-works">How it works</a>
            <a href="#themes">Themes</a>
            <a href="#faq">FAQ</a>
          </nav>
          <button className="huddle-landing__signin" type="button" onClick={() => void start('login')}>
            Sign in <ArrowUpRight size={16} strokeWidth={2.4} aria-hidden="true" />
          </button>
        </header>

        <div className="huddle-landing__prop huddle-landing__ticket" aria-hidden="true">
          <div className="huddle-landing__ticket-float">
            <div className="huddle-landing__ticket-tilt">
              <img className="huddle-landing__prop-art huddle-landing__ticket-art" src="/landing/ticket.webp" alt="" />
            </div>
          </div>
        </div>
        <div className="huddle-landing__prop huddle-landing__disco" aria-hidden="true">
          <div className="huddle-landing__disco-float">
            <img className="huddle-landing__prop-art huddle-landing__disco-art" src="/landing/disco.webp" alt="" />
          </div>
        </div>

        <div className="huddle-landing__content">
          <h1 className="huddle-landing__title" id="landing-title">
            <span className="huddle-landing__line huddle-landing__line--first">
              <span className="huddle-landing__word-one">BIG PLANS.</span>
            </span>
            <span className="huddle-landing__line huddle-landing__line--second">
              <span className="huddle-landing__strip">
                <span className="huddle-landing__word-two">ONE LINK.</span>
              </span>
            </span>
          </h1>
          <p className="huddle-landing__copy">
            Plan your event with AI and keep everyone in the loop with one live link.
          </p>
          <button className="huddle-landing__cta" type="button" onClick={() => void start('register')}>
            Create an event <ArrowUpRight size={19} strokeWidth={2.5} aria-hidden="true" />
          </button>
        </div>
      </section>
      <LandingStory onStart={() => void start('register')} />
    </main>
  );
}
