import React from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import '@fontsource/sora/latin-500.css';
import '@fontsource/sora/latin-600.css';
import '@fontsource/dm-sans/latin-400.css';
import '@fontsource/dm-sans/latin-500.css';
import '@fontsource/dm-sans/latin-600.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import './styles.css';
import './foreground.css';
import './home-typography.css';
import './font-system.css';
import './polish.css';
import App from './App';
import { normalizeRoutePath } from './routes-meta';
import { markHydrationEnd, markHydrationStart } from './lib/perf-marks';

// Warm self-hosted font faces in the background for canvas texture drawing
// without blocking React root hydration on pre-rendered HTML.
if (typeof document !== 'undefined' && 'fonts' in document) {
  void Promise.all([
    '500 16px "Sora"', '600 16px "Sora"',
    '400 16px "DM Sans"', '500 16px "DM Sans"', '600 16px "DM Sans"',
    '400 16px "IBM Plex Mono"', '500 16px "IBM Plex Mono"',
  ].map(face => document.fonts.load(face))).catch(error => {
    console.warn('CSR-RIT background font warmup warning:', error);
  });
}

const rootEl = document.getElementById('root')!;
const currentPath = normalizeRoutePath(window.location.pathname);
const prerenderedRoute = document.querySelector('meta[name="csr-ssg-route"]')?.getAttribute('content');
const canHydrate = Boolean(rootEl.hasChildNodes() && prerenderedRoute && normalizeRoutePath(prerenderedRoute) === currentPath);

const tree = (
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>
);

if (canHydrate) {
  markHydrationStart('hydrate', currentPath);
  hydrateRoot(rootEl, tree);
  queueMicrotask(markHydrationEnd);
} else {
  // SPA fallback route (e.g. /portal, /admin, or 404 served via dist/index.html):
  // clear any mismatched pre-rendered Home markup before CSR mounting.
  if (rootEl.hasChildNodes()) {
    rootEl.innerHTML = '';
  }
  markHydrationStart('csr', currentPath);
  createRoot(rootEl).render(tree);
  queueMicrotask(markHydrationEnd);
}
