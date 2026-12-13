/**
 * Post-Home scroll-idle + hover-intent prefetcher for the 3D Orbit routes.
 *
 * Design guarantees:
 * 1. Never runs during active Home scrolling — waits for a 3.5s quiet window after
 *    the last scroll/wheel/touch/pointer interaction and aborts immediately if scrolling resumes.
 * 2. Warms Orbit JS/CSS chunks (including `vendor-three`) and `.glb` models purely over the
 *    network (`fetch` into HTTP cache at `priority: 'low'`, 1 file at a time) — NEVER executes
 *    or parses Three.js on the main thread while the user is on Home.
 * 3. Respects Save-Data, slow connections (`2g`/`3g`), and background tabs (`document.hidden`).
 */

type OrbitRoute = '/projects' | '/members' | '/committee';

interface NetworkInformationLike {
  saveData?: boolean;
  effectiveType?: string;
}

const DIVISION_MODEL_IDS = [
  'ai',
  'embedded',
  'robotics',
  'software',
  'iot',
  'research',
  'operations',
] as const;

const SCROLL_IDLE_DELAY_MS = 3500;

const prefetchedRoutes = new Set<string>();
const warmedUrls = new Set<string>();
let cachedManifestAssets: string[] | null = null;

function shouldSkipBackgroundPrefetch(): boolean {
  if (typeof navigator === 'undefined') return true;
  const conn = (navigator as Navigator & { connection?: NetworkInformationLike }).connection;
  if (!conn) return false;
  if (conn.saveData) return true;
  const type = conn.effectiveType;
  return type === 'slow-2g' || type === '2g' || type === '3g';
}

/**
 * Lightweight hover/focus warmup for navbar and closing links.
 * Warms only the target route's page chunk without eagerly pulling Three.js/GLB assets.
 */
export function prefetchOrbitRoute(path: string): void {
  if (typeof window === 'undefined') return;
  if (path !== '/projects' && path !== '/members' && path !== '/committee') return;
  const route = path as OrbitRoute;
  if (prefetchedRoutes.has(route)) return;
  prefetchedRoutes.add(route);

  if (route === '/projects') {
    void import('../projects/ProjectOrbitPage').catch(() => {});
  } else if (route === '/members') {
    void import('../members/MemberOrbitPage').catch(() => {});
  } else if (route === '/committee') {
    void import('../committee/CommitteePage').catch(() => {});
  }
}

async function loadOrbitManifestAssets(signal: AbortSignal): Promise<string[]> {
  if (cachedManifestAssets) return cachedManifestAssets;
  try {
    const res = await fetch('/orbit-prefetch-manifest.json', {
      cache: 'force-cache',
      priority: 'low',
      signal,
    } as RequestInit);
    if (!res.ok) return [];
    const data = (await res.json()) as { assets?: unknown };
    if (Array.isArray(data.assets)) {
      cachedManifestAssets = data.assets.filter((item): item is string => typeof item === 'string');
      return cachedManifestAssets;
    }
  } catch {
    // Non-critical warmup or aborted due to user scroll/navigation.
  }
  return [];
}

function getModelUrls(compact: boolean): string[] {
  const suffix = compact ? '-mobile.glb' : '.glb';
  return [
    '/models/projects/manifest.json',
    ...DIVISION_MODEL_IDS.map(id => `/models/projects/${id}${suffix}`),
  ];
}

function waitForIdleSlice(): Promise<void> {
  return new Promise(resolve => {
    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      window.requestIdleCallback(() => resolve(), { timeout: 1200 });
    } else {
      setTimeout(resolve, 60);
    }
  });
}

/**
 * Schedules scroll-idle, network-only warming of Orbit JS/CSS chunks and device-matched
 * `.glb` models after Home's first frame has painted. Immediately pauses and aborts any
 * in-flight prefetch whenever the user scrolls or interacts, then resumes after 3.5s idle.
 */
export function schedulePostHomeOrbitPrefetch(compact: boolean): () => void {
  if (typeof window === 'undefined' || shouldSkipBackgroundPrefetch()) {
    return () => {};
  }

  let disposed = false;
  let running = false;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  let controller: AbortController | null = null;

  const stopActiveWork = () => {
    if (idleTimer !== null) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
    if (controller) {
      controller.abort();
      controller = null;
    }
    running = false;
  };

  const runWarmup = async () => {
    if (disposed || running || document.hidden || shouldSkipBackgroundPrefetch()) return;
    running = true;
    const localController = new AbortController();
    controller = localController;
    const { signal } = localController;

    try {
      const manifestAssets = await loadOrbitManifestAssets(signal);
      if (disposed || signal.aborted) return;

      const queue = [...manifestAssets, ...getModelUrls(compact)].filter(url => !warmedUrls.has(url));
      for (const url of queue) {
        if (disposed || signal.aborted || document.hidden) return;
        await waitForIdleSlice();
        if (disposed || signal.aborted || document.hidden) return;
        try {
          const response = await fetch(url, {
            mode: 'cors',
            credentials: 'same-origin',
            cache: 'force-cache',
            priority: 'low',
            signal,
          } as RequestInit);
          if (response.ok) {
            // Drain body off the main thread so the full response is committed to HTTP cache
            // without parsing JS or decoding 3D geometry.
            await response.arrayBuffer();
            warmedUrls.add(url);
          }
        } catch {
          if (signal.aborted || disposed) return;
          // Skip transient errors and continue with remaining assets.
        }
      }
    } finally {
      if (controller === localController) controller = null;
      running = false;
    }
  };

  const armIdleTimer = () => {
    if (disposed || document.hidden) return;
    stopActiveWork();
    idleTimer = setTimeout(() => {
      idleTimer = null;
      void runWarmup();
    }, SCROLL_IDLE_DELAY_MS);
  };

  const onVisibility = () => {
    if (document.hidden) stopActiveWork();
    else armIdleTimer();
  };

  const passive = { passive: true } as const;
  window.addEventListener('scroll', armIdleTimer, passive);
  window.addEventListener('wheel', armIdleTimer, passive);
  window.addEventListener('touchstart', armIdleTimer, passive);
  window.addEventListener('pointerdown', armIdleTimer, passive);
  document.addEventListener('visibilitychange', onVisibility);

  armIdleTimer();

  return () => {
    disposed = true;
    stopActiveWork();
    window.removeEventListener('scroll', armIdleTimer);
    window.removeEventListener('wheel', armIdleTimer);
    window.removeEventListener('touchstart', armIdleTimer);
    window.removeEventListener('pointerdown', armIdleTimer);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}
