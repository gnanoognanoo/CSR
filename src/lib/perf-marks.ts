/**
 * Lightweight browser performance instrumentation separating:
 * 1. Initial render & root hydration (`csr:hydrate-*`)
 * 2. Client-only 3D WebGL / Cinema initialization (`csr:3d-*`, `csr:cinema-*`)
 */
export interface CsrPerfSnapshot {
  mode: 'hydrate' | 'csr';
  route: string;
  hydrateMs?: number;
  cinemaReadyMs?: number;
  threeInitMs?: number;
  threeRoute?: string;
}

declare global {
  interface Window {
    __CSR_PERF__?: CsrPerfSnapshot;
  }
}

function getPerfStore(): CsrPerfSnapshot | null {
  if (typeof window === 'undefined') return null;
  if (!window.__CSR_PERF__) {
    window.__CSR_PERF__ = {
      mode: 'csr',
      route: window.location.pathname,
    };
  }
  return window.__CSR_PERF__;
}

export function markHydrationStart(mode: 'hydrate' | 'csr', route: string) {
  if (typeof performance === 'undefined') return;
  const store = getPerfStore();
  if (store) {
    store.mode = mode;
    store.route = route;
  }
  try {
    performance.mark('csr:hydrate-start');
  } catch {}
}

export function markHydrationEnd() {
  if (typeof performance === 'undefined') return;
  try {
    performance.mark('csr:hydrate-end');
    const measure = performance.measure('csr:hydrate', 'csr:hydrate-start', 'csr:hydrate-end');
    const store = getPerfStore();
    if (store) store.hydrateMs = Number(measure.duration.toFixed(2));
  } catch {}
}

export function mark3DInitStart(route: string) {
  if (typeof performance === 'undefined') return;
  const store = getPerfStore();
  if (store) store.threeRoute = route;
  try {
    performance.mark('csr:3d-mount-start');
  } catch {}
}

export function mark3DInitReady(route: string) {
  if (typeof performance === 'undefined') return;
  try {
    performance.mark('csr:3d-first-frame');
    const measure = performance.measure('csr:3d-init', 'csr:3d-mount-start', 'csr:3d-first-frame');
    const store = getPerfStore();
    if (store) {
      store.threeRoute = route;
      store.threeInitMs = Number(measure.duration.toFixed(2));
    }
  } catch {}
}

export function markCinemaReady() {
  if (typeof performance === 'undefined') return;
  try {
    performance.mark('csr:cinema-ready');
    const store = getPerfStore();
    if (store) store.cinemaReadyMs = Number(performance.now().toFixed(2));
  } catch {}
}
