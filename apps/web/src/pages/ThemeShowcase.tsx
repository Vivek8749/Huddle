import { useLayoutEffect, useRef } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import './theme-showcase.css';

gsap.registerPlugin(ScrollTrigger);

const posters = [
  {
    theme: 'Night',
    image: '/landing/night.webp',
    className: 'ts-poster--night',
    title: (
      <>
        AFTER
        <br />
        HOURS
      </>
    ),
    detail: 'LIVE MUSIC · SATURDAY, 9 PM',
    venue: 'THE BLUE ROOM',
  },
  {
    theme: 'Editorial',
    image: '/landing/editorial.webp',
    className: 'ts-poster--editorial',
    title: (
      <>
        Asha
        <br />
        <i>&amp; Ravi</i>
      </>
    ),
    detail: 'A CELEBRATION OF LOVE',
    venue: 'OCTOBER 18 · 4:30 PM',
  },
  {
    theme: 'Summit',
    image: '/landing/summit.webp',
    className: 'ts-poster--summit',
    title: (
      <>
        FORM
        <br />
        <span>/ 26</span>
      </>
    ),
    detail: 'DESIGN CONFERENCE',
    venue: 'MUMBAI · NOV 06',
  },
];

export function ThemeShowcase() {
  const root = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const section = root.current;
    if (!section) return;

    const media = gsap.matchMedia(section);
    media.add('(min-width: 761px) and (prefers-reduced-motion: no-preference)', () => {
      const pin = section.querySelector<HTMLElement>('.ts-pin');
      const rail = section.querySelector<HTMLElement>('.ts-rail');
      if (!pin || !rail) return;

      const distance = () => Math.max(0, rail.scrollWidth - pin.clientWidth);
      const tween = gsap.to(rail, {
        x: () => -distance(),
        ease: 'none',
        scrollTrigger: {
          trigger: section,
          pin,
          start: 'top top',
          end: () => `+=${Math.max(1, distance() * 1.3)}`,
          scrub: 0.8,
          anticipatePin: 1,
          invalidateOnRefresh: true,
        },
      });
      return () => {
        tween.scrollTrigger?.kill();
        tween.kill();
      };
    });

    return () => media.revert();
  }, []);

  return (
    <section className="theme-showcase" id="themes" ref={root} aria-labelledby="ts-title">
      <div className="ts-pin">
        <div className="ts-rail">
          <header className="ts-heading">
            <p className="ts-kicker">03 / THEMES</p>
            <h2 id="ts-title">
              FIND YOUR <span>LOOK.</span>
            </h2>
            <p className="ts-intro">Pick a theme, add photos and make the page yours.</p>
          </header>
          <div className="ts-track" role="region" aria-label="Sample event page themes" tabIndex={0}>
            {posters.map((poster) => (
              <article className="ts-card" key={poster.theme}>
                <div className={`ts-poster ${poster.className}`}>
                  <img className="ts-photo" src={poster.image} alt="" />
                  <div className="ts-poster-type">
                    <h3>{poster.title}</h3>
                    <p>{poster.detail}</p>
                  </div>
                  <p className="ts-venue">{poster.venue}</p>
                </div>
                <p className="ts-caption">
                  {poster.theme} <span>THEME</span>
                </p>
              </article>
            ))}
          </div>
          <p className="ts-swipe-hint" aria-hidden="true">
            SWIPE TO EXPLORE →
          </p>
        </div>
      </div>
    </section>
  );
}
