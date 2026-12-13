import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(root, 'dist');

const EXPECTED_SSG_ROUTES = [
  { route: '/', file: 'dist/index.html', marker: 'CSR<span class="hero-title-dash">—</span>RIT', title: 'CSR-RIT — Rajalakshmi Institute of Technology' },
  { route: '/announcements', file: 'dist/announcements/index.html', marker: 'Announcements', title: 'Announcements — CSR-RIT' },
  { route: '/committee', file: 'dist/committee/index.html', marker: 'Core Committee', title: 'Core Committee — CSR-RIT' },
  { route: '/projects', file: 'dist/projects/index.html', marker: 'PROJECT ARCHIVE', title: 'Projects — CSR-RIT' },
  { route: '/members', file: 'dist/members/index.html', marker: 'MEMBER PORTFOLIO', title: 'Member Portfolio — CSR-RIT' },
  { route: '/join', file: 'dist/join/index.html', marker: 'Cohort admissions criteria', title: 'Join Community — CSR-RIT' },
  { route: '/login', file: 'dist/login/index.html', marker: 'Portal sign in', title: 'Sign In — CSR-RIT' },
];

test('pre-rendered SSG HTML files exist with non-empty root markup, route metadata, and font preloads', t => {
  if (!existsSync(path.join(distDir, 'index.html'))) {
    t.skip('dist/ has not been built yet');
    return;
  }

  for (const spec of EXPECTED_SSG_ROUTES) {
    const absPath = path.join(root, spec.file);
    assert.equal(existsSync(absPath), true, `Missing pre-rendered HTML for ${spec.route} at ${spec.file}`);
    const html = readFileSync(absPath, 'utf8');

    assert.match(html, new RegExp(`<meta name="csr-ssg-route" content="${spec.route.replace('/', '\\/')}"\\s*/?>`), `Missing csr-ssg-route meta on ${spec.route}`);
    assert.ok(html.includes(`<title>${spec.title}</title>`), `Expected title "${spec.title}" on ${spec.route}`);
    assert.ok(!html.includes('<div id="root"></div>'), `Root container is empty on ${spec.route}`);
    assert.ok(html.includes(spec.marker), `Expected pre-rendered content "${spec.marker}" on ${spec.route}`);
    assert.match(html, /<link rel="preload" as="font" type="font\/woff2"/, `Missing WOFF2 font preloads on ${spec.route}`);
    assert.ok(!html.includes('Loading members'), `Found unseeded loading placeholder on ${spec.route}`);
    assert.ok(!html.includes('Verifying secure credentials'), `Found protected auth placeholder on ${spec.route}`);
  }
});

test('SSG excludes vendor-three and vendor-supabase from root modulepreload links and keeps auth routes CSR-only', t => {
  const homeHtmlPath = path.join(distDir, 'index.html');
  if (!existsSync(homeHtmlPath)) {
    t.skip('dist/ has not been built yet');
    return;
  }

  const homeHtml = readFileSync(homeHtmlPath, 'utf8');
  assert.ok(!homeHtml.includes('vendor-three'), 'Home HTML must not preload vendor-three');
  assert.ok(!homeHtml.includes('vendor-supabase'), 'Home HTML must not preload vendor-supabase');
  assert.ok(homeHtml.includes('/sequences/01-desk/frame_0001.webp'), 'Home HTML must preload WebP poster frame');
  const projectsHtml = readFileSync(path.join(distDir, 'projects', 'index.html'), 'utf8');
  assert.match(projectsHtml, /ProjectOrbitPage-[^"]+\.css/, '/projects HTML must inline route CSS link to avoid FOUC');
  assert.equal(existsSync(path.join(distDir, 'portal', 'index.html')), false, '/portal must remain CSR-only');
  assert.equal(existsSync(path.join(distDir, 'admin', 'index.html')), false, '/admin must remain CSR-only');
  assert.equal(existsSync(path.join(root, 'dist-ssr')), false, 'Temporary dist-ssr directory should be cleaned up');
});
