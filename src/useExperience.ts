import { useEffect, useState, type RefObject } from 'react';
import { FrameEngine } from './frame-engine';
import { markCinemaReady } from './lib/perf-marks';
import { schedulePostHomeOrbitPrefetch } from './lib/orbit-prefetch';

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

export function useExperience(root: RefObject<HTMLDivElement | null>, canvas: RefObject<HTMLCanvasElement | null>) {
  const [chapter] = useState(0);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => setReduced(media.matches);
    change();
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);

  useEffect(() => {
    if (!root.current || !canvas.current) return;
    const element = root.current;
    const mobile = matchMedia('(max-width: 760px)').matches;
    let engine: FrameEngine | undefined;

    let cancelOrbitPrefetch: (() => void) | undefined;
    const triggerPostHomePrefetch = () => {
      if (!cancelOrbitPrefetch) cancelOrbitPrefetch = schedulePostHomeOrbitPrefetch(mobile);
    };

    if (!reduced) {
      engine = new FrameEngine(canvas.current, mobile, false, ok => {
        markCinemaReady();
        setReady(true);
        setFailed(!ok);
        triggerPostHomePrefetch();
      });
    } else {
      markCinemaReady();
      setReady(true);
      triggerPostHomePrefetch();
    }

    // Never block navigation or content for a stalled connection.
    const timeout = setTimeout(() => { setReady(true); }, 4500);

    const chapters = Array.from(element.querySelectorAll<HTMLElement>('[data-chapter]'));
    const processScaleSpans = Array.from(element.querySelectorAll<HTMLElement>('.process-scale > span'));
    const navLinks = Array.from(document.querySelectorAll<HTMLElement>('.chapter-nav a'));
    const revealNodes = Array.from(element.querySelectorAll<HTMLElement>('[data-reveal]'));

    // Smooth-scroll in-page anchor links natively without wheel hijacking.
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

    // Single lightweight IntersectionObserver for [data-reveal] (zero scroll-tick JS).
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

    // Cache chapter vertical bounds so scroll handling does ZERO layout reads (no reflows).
    let metrics: { top: number; span: number }[] = [];
    const measure = () => {
      const scrollTop = window.scrollY;
      const vh = window.innerHeight || 1;
      metrics = chapters.map((section, index) => {
        const rect = section.getBoundingClientRect();
        const top = rect.top + scrollTop;
        const height = rect.height;
        // Last chapter ends when its bottom reaches viewport bottom; earlier chapters end at next chapter top.
        const span = Math.max(1, index === chapters.length - 1 ? height - vh : height);
        return { top, span };
      });
    };

    let activeChapter = -1;
    let activeScaleStep = -1;
    let scrollRaf = 0;

    const syncScroll = () => {
      scrollRaf = 0;
      if (!metrics.length) measure();
      const y = window.scrollY + 1;
      let index = 0;
      for (let i = 0; i < metrics.length; i++) {
        if (y >= metrics[i].top) index = i;
        else break;
      }
      const { top, span } = metrics[index];
      const progress = clamp((y - top) / span, 0, 1);

      if (activeChapter !== index) {
        activeChapter = index;
        // Update chapter nav directly in the DOM so scrolling never triggers a React re-render of <Home />.
        for (let i = 0; i < navLinks.length; i++) {
          const isCurrent = i === index;
          navLinks[i].classList.toggle('current', isCurrent);
          if (isCurrent) navLinks[i].setAttribute('aria-current', 'step');
          else navLinks[i].removeAttribute('aria-current');
        }
      }

      engine?.update(index, progress);

      if (index === 1 && processScaleSpans.length) {
        const activeStep = Math.min(4, Math.floor(progress * 5));
        if (activeScaleStep !== activeStep) {
          activeScaleStep = activeStep;
          for (let i = 0; i < processScaleSpans.length; i++) {
            processScaleSpans[i].classList.toggle('is-active', i === activeStep);
          }
        }
      }
    };

    const onScroll = () => {
      if (!scrollRaf) scrollRaf = requestAnimationFrame(syncScroll);
    };

    measure();
    syncScroll();
    window.addEventListener('scroll', onScroll, { passive: true });

    const observer = new IntersectionObserver(
      entries => entries.forEach(entry => {
        if (entry.isIntersecting) engine?.prefetch(Number((entry.target as HTMLElement).dataset.chapter));
      }),
      { rootMargin: '250px' }
    );
    chapters.forEach(section => observer.observe(section));

    let layoutTimer: ReturnType<typeof setTimeout> | undefined;
    const remeasure = () => {
      clearTimeout(layoutTimer);
      layoutTimer = setTimeout(() => {
        measure();
        onScroll();
      }, 160);
    };

    const layoutObserver = new ResizeObserver(remeasure);
    chapters.forEach(section => layoutObserver.observe(section));

    if ('fonts' in document) {
      document.fonts.ready.then(remeasure);
    }
    const onLoad = () => remeasure();
    window.addEventListener('load', onLoad, { once: true });

    const onResize = () => {
      engine?.resize();
      remeasure();
    };
    window.addEventListener('resize', onResize, { passive: true });

    return () => {
      clearTimeout(timeout);
      clearTimeout(layoutTimer);
      cancelAnimationFrame(scrollRaf);
      element.removeEventListener('click', onAnchorClick);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('load', onLoad);
      revealObserver?.disconnect();
      layoutObserver.disconnect();
      observer.disconnect();
      cancelOrbitPrefetch?.();
      engine?.destroy();
    };
  }, [root, canvas, reduced]);

  return { chapter, ready, failed, reduced };
}
