/**
 * Post-Home idle + navigation-intent prefetcher for the 3D Orbit routes.
 * Keeps Home's initial load completely free of Three.js (`vendor-three` ~290 kB gzip)
 * and `.glb` models, then warms those chunks/models during idle time AFTER Home
 * draws its first cinema frame so navigating to Projects, Members, or Core Committee
 * feels near-instant.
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

const prefetchedRoutes = new Set<string>();
let modelsPrefetched = false;

function shouldSkipBackgroundPrefetch(): boolean {
  if (typeof navigator === 'undefined') return true;
  const conn = (navigator as Navigator & { connection?: NetworkInformationLike }).connection;
  if (!conn) return false;
  if (conn.saveData) return true;
  const type = conn.effectiveType;
  return type === 'slow-2g' || type === '2g' || type === '3g';
}

export function prefetchOrbitRoute(path: string): void {
  if (typeof window === 'undefined') return;
  if (path !== '/projects' && path !== '/members' && path !== '/committee') return;
  const route = path as OrbitRoute;
  if (prefetchedRoutes.has(route)) return;
  prefetchedRoutes.add(route);

  if (route === '/projects') {
    void import('../projects/ProjectOrbitPage').catch(() => {});
    void import('../projects/OrbitScene').catch(() => {});
    const compact = typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 760px)').matches;
    void prefetchProjectModels(compact);
  } else if (route === '/members') {
    void import('../members/MemberOrbitPage').catch(() => {});
    void import('../members/MemberOrbitScene').catch(() => {});
  } else if (route === '/committee') {
    void import('../committee/CommitteePage').catch(() => {});
    void import('../members/MemberOrbitScene').catch(() => {});
  }
}

export async function prefetchProjectModels(compact: boolean): Promise<void> {
  if (typeof window === 'undefined' || modelsPrefetched) return;
  if (shouldSkipBackgroundPrefetch()) return;
  modelsPrefetched = true;

  const suffix = compact ? '-mobile.glb' : '.glb';
  const urls = [
    '/models/projects/manifest.json',
    ...DIVISION_MODEL_IDS.map(id => `/models/projects/${id}${suffix}`),
  ];

  // Warm at most 2 low-priority requests at a time so active Home frames stay uncontested.
  const queue = [...urls];
  const worker = async () => {
    while (queue.length > 0) {
      if (typeof document !== 'undefined' && document.hidden) return;
      const url = queue.shift()!;
      try {
        await fetch(url, { cache: 'force-cache', priority: 'low' } as RequestInit);
      } catch {
        // Non-critical warmup; ignore transient network errors.
      }
    }
  };

  await Promise.all([worker(), worker()]);
}

/**
 * Schedules background warming of the 3D Orbit JS chunks and matching `.glb` models
 * after Home's first frame has painted and the main thread is idle.
 */
export function schedulePostHomeOrbitPrefetch(compact: boolean): () => void {
  if (typeof window === 'undefined' || shouldSkipBackgroundPrefetch()) {
    return () => {};
  }

  let cancelled = false;
  let idleHandle: number | null = null;

  const runWarmup = () => {
    if (cancelled || (typeof document !== 'undefined' && document.hidden)) return;
    prefetchOrbitRoute('/projects');
    prefetchOrbitRoute('/members');
    prefetchOrbitRoute('/committee');
    void prefetchProjectModels(compact);
  };

  // Let Home settle past initial scroll/frame warmup before pulling 3D assets.
  const delayTimer = window.setTimeout(() => {
    if (cancelled) return;
    if ('requestIdleCallback' in window) {
      idleHandle = window.requestIdleCallback(runWarmup, { timeout: 4000 });
    } else {
      runWarmup();
    }
  }, 1400);

  return () => {
    cancelled = true;
    window.clearTimeout(delayTimer);
    if (idleHandle !== null && 'cancelIdleCallback' in window) {
      window.cancelIdleCallback(idleHandle);
    }
  };
}
