// src/components/ScrollFloat.jsx
import { Fragment, useEffect, useMemo, useRef } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { playIfStuck, prefersReducedMotion } from '../lib/motion';
import './ScrollFloat.css';

gsap.registerPlugin(ScrollTrigger);

/**
 * ScrollFloat - animates text character-by-character when it enters the viewport.
 *
 * If `children` is a string → split into chars and animate each one with stagger.
 * If `children` is a ReactNode (JSX) → fades/slides the whole block in.
 *
 * Props:
 *  as            - HTML tag for the wrapper (default: 'h2')
 *  className     - classes applied to the wrapper element
 *  animationDuration, ease, scrollStart, stagger - GSAP options
 *  scrub         - if true, ties animation to scroll position (legacy). Default: false.
 */
const ScrollFloat = ({
  children,
  as = 'h2',
  className = '',
  animationDuration = 0.8,
  ease = 'back.out(1.7)',
  scrollStart = 'top 88%',
  scrollEnd = 'bottom 20%',   // only used when scrub=true
  stagger = 0.025,
  scrub = false,
  scrollContainerRef,
}) => {
  const Tag = as;
  const containerRef = useRef(null);
  const isString = typeof children === 'string';

  // Split string into chars only if children is a plain string
  const splitText = useMemo(() => {
    if (!isString) return null;

    // Words stay together so a line never breaks in the middle of one.
    return children.split(' ').map((word, wi) => (
      <Fragment key={wi}>
        {wi > 0 && ' '}
        <span className="scroll-float-word">
          {word.split('').map((char, ci) => (
            // overflow:hidden container so the slide-up clips nicely
            <span
              key={ci}
              style={{ display: 'inline-block', overflow: 'hidden', lineHeight: 'inherit' }}
            >
              <span className="scroll-float-char" style={{ display: 'inline-block' }}>
                {char}
              </span>
            </span>
          ))}
        </span>
      </Fragment>
    ));
  }, [children, isString]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || prefersReducedMotion()) return;

    const scroller =
      scrollContainerRef && scrollContainerRef.current
        ? scrollContainerRef.current
        : window;

    let targets;

    if (isString) {
      targets = el.querySelectorAll('.scroll-float-char');
    } else {
      targets = [el];
    }

    if (!targets.length) return;

    // Set initial hidden state immediately (avoids flash of visible text)
    gsap.set(targets, {
      opacity: 0,
      yPercent: isString ? 110 : 28,
      scaleY: isString ? 2.0 : 1,
      scaleX: isString ? 0.75 : 1,
      transformOrigin: '50% 100%',
    });

    const anim = gsap.to(targets, {
      duration: animationDuration,
      ease,
      opacity: 1,
      yPercent: 0,
      scaleY: 1,
      scaleX: 1,
      stagger: isString ? stagger : 0,
      ...(scrub
        ? {
            scrollTrigger: {
              trigger: el,
              scroller,
              start: scrollStart,
              end: scrollEnd,
              scrub: 1.2,
            },
          }
        : {
            scrollTrigger: {
              trigger: el,
              scroller,
              start: scrollStart,
              toggleActions: 'play none none none',
              once: true,
            },
          }),
    });

    const stopGuard = scrub ? () => {} : playIfStuck(el, anim);

    return () => {
      stopGuard();
      anim.scrollTrigger?.kill();
      anim.kill();
      // Never leave the heading stuck invisible.
      gsap.set(targets, { clearProps: 'opacity,transform' });
    };
  }, [
    isString,
    scrub,
    scrollContainerRef,
    animationDuration,
    ease,
    scrollStart,
    scrollEnd,
    stagger,
  ]);

  return (
    <Tag ref={containerRef} className={`scroll-float ${className}`}>
      {isString ? (
        <>
          <span className="sr-only">{children}</span>
          <span className="scroll-float-text" aria-hidden="true">
            {splitText}
          </span>
        </>
      ) : (
        children
      )}
    </Tag>
  );
};

export default ScrollFloat;
