import { useEffect, useState, type RefObject } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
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
    let lenis: Lenis | undefined;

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

    const ticker = (time: number) => {
      lenis?.raf(time * 1000);
    };

    if (!reduced) {
      lenis = new Lenis({
        duration: 0.8,
        easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
        smoothWheel: true,
        wheelMultiplier: 1.0,
        touchMultiplier: 1.5,
        syncTouch: false,
        anchors: true,
      });

      lenis.on('scroll', ScrollTrigger.update);
      gsap.ticker.add(ticker);
      gsap.ticker.lagSmoothing(0);
    }

    const chapters = Array.from(element.querySelectorAll<HTMLElement>('[data-chapter]'));
    const processScaleSpans = Array.from(element.querySelectorAll<HTMLElement>('.process-scale > span'));
    const navLinks = Array.from(document.querySelectorAll<HTMLElement>('.chapter-nav a'));
    let activeChapter = -1;
    let activeScaleStep = -1;

    const ctx = gsap.context(() => {
      if (!reduced) {
        ScrollTrigger.create({
          trigger: element,
          start: 'top top',
          end: 'bottom bottom',
          pin: element.querySelector('.cinema'),
          pinSpacing: false,
          anticipatePin: 1,
        });
      }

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
        // GPU transform/opacity animation avoids layout thrashing from letter-spacing
        gsap.fromTo(
          '.hero-title',
          { opacity: 0.4, y: 15 },
          { opacity: 1, y: 0, duration: 1.1, ease: 'power2.out', force3D: true }
        );

        // Smooth reveal on entry with hardware acceleration
        element.querySelectorAll<HTMLElement>('[data-reveal]').forEach(node => {
          gsap.fromTo(
            node,
            { y: mobile ? 16 : 28, opacity: 0.15 },
            {
              y: 0,
              opacity: 1,
              duration: 0.75,
              ease: 'power2.out',
              force3D: true,
              scrollTrigger: {
                trigger: node,
                start: 'top 92%',
                toggleActions: 'play none none reverse',
                fastScrollEnd: true,
              },
            }
          );
        });

        // Parallax locked to Lenis smooth scroll without lagging/dragging delay
        element.querySelectorAll<HTMLElement>('[data-parallax]').forEach(node => {
          const distance = Number(node.dataset.parallax) || 40;
          gsap.fromTo(
            node,
            { y: 15 },
            {
              y: -distance,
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
      { rootMargin: '150px' }
    );
    chapters.forEach(section => observer.observe(section));

    let layoutFrame = 0;
    const layoutObserver = new ResizeObserver(() => {
      cancelAnimationFrame(layoutFrame);
      layoutFrame = requestAnimationFrame(() => ScrollTrigger.refresh());
    });
    chapters.forEach(section => layoutObserver.observe(section));

    // Refresh ScrollTrigger accurately once web fonts and window resources finish loading
    if ('fonts' in document) {
      document.fonts.ready.then(() => {
        ScrollTrigger.refresh();
      });
    }
    const onLoad = () => ScrollTrigger.refresh();
    window.addEventListener('load', onLoad, { once: true });

    const resize = () => engine?.resize();
    window.addEventListener('resize', resize);

    // Optimized mouse parallax using gsap.quickTo to eliminate DOM querying and tween creation on pointermove
    const cinemaCanvas = element.querySelector('.cinema canvas');
    const heroContent = element.querySelector('.hero-content');
    const heroAnnot = element.querySelector('.hero-annotation');

    const qCanvasX = cinemaCanvas ? gsap.quickTo(cinemaCanvas, 'x', { duration: 1.3, ease: 'power2.out', force3D: true }) : null;
    const qCanvasY = cinemaCanvas ? gsap.quickTo(cinemaCanvas, 'y', { duration: 1.3, ease: 'power2.out', force3D: true }) : null;
    const qHeroX = heroContent ? gsap.quickTo(heroContent, 'x', { duration: 1.5, ease: 'power2.out', force3D: true }) : null;
    const qHeroY = heroContent ? gsap.quickTo(heroContent, 'y', { duration: 1.5, ease: 'power2.out', force3D: true }) : null;
    const qAnnotX = heroAnnot ? gsap.quickTo(heroAnnot, 'x', { duration: 1.6, ease: 'power2.out', force3D: true }) : null;
    const qAnnotY = heroAnnot ? gsap.quickTo(heroAnnot, 'y', { duration: 1.6, ease: 'power2.out', force3D: true }) : null;

    const mouse = (event: PointerEvent) => {
      if (reduced || mobile || event.pointerType !== 'mouse') return;
      const nx = event.clientX / window.innerWidth - 0.5;
      const ny = event.clientY / window.innerHeight - 0.5;
      qCanvasX?.(nx * 12);
      qCanvasY?.(ny * 12);
      qHeroX?.(nx * 18);
      qHeroY?.(ny * 18);
      qAnnotX?.(nx * 32);
      qAnnotY?.(ny * 32);
    };
    window.addEventListener('pointermove', mouse, { passive: true });

    const refresh = requestAnimationFrame(() => ScrollTrigger.refresh());

    return () => {
      clearTimeout(timeout);
      cancelAnimationFrame(refresh);
      cancelAnimationFrame(layoutFrame);
      layoutObserver.disconnect();
      ctx.revert();
      observer.disconnect();
      gsap.killTweensOf('.cinema canvas, .hero-content, .hero-annotation');
      engine?.destroy();
      lenis?.destroy();
      gsap.ticker.remove(ticker);
      window.removeEventListener('resize', resize);
      window.removeEventListener('load', onLoad);
      window.removeEventListener('pointermove', mouse);
    };
  }, [root, canvas, reduced]);

  return { chapter, ready, failed, reduced };
}
