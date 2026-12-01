import { useEffect, useState, type RefObject } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { FrameEngine } from './frame-engine';

gsap.registerPlugin(ScrollTrigger);

export function useExperience(root: RefObject<HTMLDivElement | null>, canvas: RefObject<HTMLCanvasElement | null>) {
  const [chapter, setChapter] = useState(0);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);

  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => setReduced(media.matches);
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);

  useEffect(() => {
    if (!root.current || !canvas.current) return;
    const element = root.current;
    const mobile = matchMedia('(max-width: 760px)').matches;
    let engine: FrameEngine | undefined;

    if (!reduced) {
      engine = new FrameEngine(canvas.current, mobile, false, ok => {
        setReady(true);
        setFailed(!ok);
      });
    } else {
      setReady(true);
    }

    // Never block navigation or content for a stalled connection.
    const timeout = setTimeout(() => { setReady(true); }, 4500);

    const chapters = Array.from(element.querySelectorAll<HTMLElement>('[data-chapter]'));
    const processScaleSpans = Array.from(element.querySelectorAll<HTMLElement>('.process-scale > span'));
    const navLinks = Array.from(document.querySelectorAll<HTMLElement>('.chapter-nav a'));
    const revealNodes = Array.from(element.querySelectorAll<HTMLElement>('[data-reveal]'));
    let activeChapter = -1;
    let activeScaleStep = -1;

    // Native compositor-thread scrolling with zero wheel hijacking.
    // Smooth-scroll in-page anchor links natively.
    const onAnchorClick = (event: MouseEvent) => {
      const anchor = (event.target as HTMLElement | null)?.closest<HTMLAnchorElement>('a[href^="#"]');
      if (!anchor) return;
      const id = anchor.getAttribute('href')?.slice(1);
      if (!id) return;
      const target = document.getElementById(id);
      if (!target) return;
      event.preventDefault();
      target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    };
    element.addEventListener('click', onAnchorClick);

    // Single lightweight IntersectionObserver for [data-reveal] instead of 35+ GSAP ScrollTriggers.
    let revealObserver: IntersectionObserver | undefined;
    if (!reduced && 'IntersectionObserver' in window) {
      revealObserver = new IntersectionObserver(
        entries => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              entry.target.classList.add('is-revealed');
              revealObserver?.unobserve(entry.target);
            }
          }
        },
        { rootMargin: '0px 0px -6% 0px', threshold: 0.05 }
      );
      revealNodes.forEach(node => revealObserver!.observe(node));
    } else {
      revealNodes.forEach(node => node.classList.add('is-revealed'));
    }

    const ctx = gsap.context(() => {
      chapters.forEach((section, index) => {
        const update = (progress: number) => {
          if (activeChapter !== index) {
            activeChapter = index;
            setChapter(index);
            navLinks.forEach((link, i) => {
              link.classList.toggle('current', i === index);
              if (i === index) link.setAttribute('aria-current', 'step');
              else link.removeAttribute('aria-current');
            });
          }
          engine?.update(index, progress);
          if (index === 1 && processScaleSpans.length) {
            const activeStep = Math.min(4, Math.floor(progress * 5));
            if (activeScaleStep !== activeStep) {
              activeScaleStep = activeStep;
              processScaleSpans.forEach((node, i) =>
                node.classList.toggle('is-active', i === activeStep)
              );
            }
          }
        };

        // One-pixel tolerance accounts for native subpixel scroll rounding at anchor targets.
        ScrollTrigger.create({
          trigger: section,
          start: 'top top+=1',
          end: index === chapters.length - 1 ? 'bottom bottom' : 'bottom top+=1',
          onUpdate: self => { if (self.isActive) update(self.progress); },
          onEnter: self => update(self.progress),
          onEnterBack: self => update(self.progress),
        });
      });

      if (!reduced) {
        gsap.fromTo(
          '.hero-title',
          { opacity: 0.4, y: 15 },
          { opacity: 1, y: 0, duration: 0.9, ease: 'power2.out', force3D: true }
        );

        // Only major headings/stats use scrubbed GPU parallax; skip small micro-shifts
        element.querySelectorAll<HTMLElement>('[data-parallax]').forEach(node => {
          const distance = Number(node.dataset.parallax) || 40;
          if (distance < 35) return;
          gsap.fromTo(
            node,
            { y: 12 },
            {
              y: -Math.round(distance * 0.7),
              ease: 'none',
              force3D: true,
              scrollTrigger: {
                trigger: node.closest('.story-beat') || node,
                start: 'top bottom',
                end: 'bottom top',
                scrub: true,
              },
            }
          );
        });
      }
    }, element);

    const observer = new IntersectionObserver(
      entries => entries.forEach(entry => {
        if (entry.isIntersecting) engine?.prefetch(Number((entry.target as HTMLElement).dataset.chapter));
      }),
      { rootMargin: '250px' }
    );
    chapters.forEach(section => observer.observe(section));

    let layoutTimer: ReturnType<typeof setTimeout> | undefined;
    const layoutObserver = new ResizeObserver(() => {
      clearTimeout(layoutTimer);
      layoutTimer = setTimeout(() => ScrollTrigger.refresh(), 180);
    });
    chapters.forEach(section => layoutObserver.observe(section));

    if ('fonts' in document) {
      document.fonts.ready.then(() => ScrollTrigger.refresh());
    }
    const onLoad = () => ScrollTrigger.refresh();
    window.addEventListener('load', onLoad, { once: true });

    const resize = () => engine?.resize();
    window.addEventListener('resize', resize, { passive: true });

    const refresh = requestAnimationFrame(() => ScrollTrigger.refresh());

    return () => {
      clearTimeout(timeout);
      clearTimeout(layoutTimer);
      cancelAnimationFrame(refresh);
      element.removeEventListener('click', onAnchorClick);
      revealObserver?.disconnect();
      layoutObserver.disconnect();
      ctx.revert();
      ScrollTrigger.getAll().forEach(t => t.kill());
      observer.disconnect();
      engine?.destroy();
      window.removeEventListener('resize', resize);
      window.removeEventListener('load', onLoad);
    };
  }, [root, canvas, reduced]);

  return { chapter, ready, failed, reduced };
}
