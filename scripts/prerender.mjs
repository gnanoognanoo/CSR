import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(root, 'dist');
const ssrDir = path.join(root, 'dist-ssr');
const templatePath = path.join(distDir, 'index.html');
const manifestPath = path.join(distDir, '.vite', 'manifest.json');

const ROUTE_ENTRY_MODULES = {
  '/committee': { key: 'src/committee/CommitteePage.tsx', chunkName: 'CommitteePage' },
  '/projects': { key: 'src/projects/ProjectOrbitPage.tsx', chunkName: 'ProjectOrbitPage' },
  '/members': { key: 'src/members/MemberOrbitPage.tsx', chunkName: 'MemberOrbitPage' },
  '/join': { key: 'src/join/JoinCommunityPage.tsx', chunkName: 'JoinCommunityPage' },
  '/login': { key: 'src/auth/LoginPage.tsx', chunkName: 'LoginPage' },
};

const PRIMARY_FONT_PRELOAD_PREFIXES = [
  'sora-latin-500-normal',
  'dm-sans-latin-400-normal',
  'dm-sans-latin-500-normal',
  'ibm-plex-mono-latin-400-normal',
];

function escapeHtmlAttr(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function resolveManifestKey(manifest, routeEntry) {
  if (!routeEntry) return null;
  if (manifest[routeEntry.key]) return routeEntry.key;
  for (const [key, chunk] of Object.entries(manifest)) {
    if (chunk?.name === routeEntry.chunkName && chunk?.file?.endsWith('.js')) {
      return key;
    }
  }
  return null;
}

function collectCssForEntry(manifest, entryKey, seen = new Set()) {
  if (!entryKey || seen.has(entryKey)) return [];
  seen.add(entryKey);
  const chunk = manifest[entryKey];
  if (!chunk) return [];
  const css = [...(chunk.css ?? [])];
  for (const imp of chunk.imports ?? []) {
    css.push(...collectCssForEntry(manifest, imp, seen));
  }
  return Array.from(new Set(css));
}

function collectAssetsForEntry(manifest, entryKey, seen = new Set(), out = { js: new Set(), css: new Set() }) {
  if (!entryKey || seen.has(entryKey)) return out;
  seen.add(entryKey);
  const chunk = manifest[entryKey];
  if (!chunk || chunk.isEntry) return out;
  // Skip already-loaded root / non-orbit chunks so idle prefetch stays focused on Orbit + 3D.
  if (chunk.file && /(?:vendor-react|vendor-supabase|supabase-|LoginPage|AdminDashboard|MemberPortalPage|JoinCommunityPage)/.test(chunk.file)) {
    return out;
  }
  if (chunk.file?.endsWith('.js')) out.js.add(`/${chunk.file}`);
  for (const cssFile of chunk.css ?? []) out.css.add(`/${cssFile}`);
  for (const imp of chunk.imports ?? []) collectAssetsForEntry(manifest, imp, seen, out);
  for (const dyn of chunk.dynamicImports ?? []) collectAssetsForEntry(manifest, dyn, seen, out);
  return out;
}

function getFontPreloadLinks() {
  const assetsDir = path.join(distDir, 'assets');
  if (!existsSync(assetsDir)) return '';
  const files = readdirSync(assetsDir);
  const preloads = [];
  for (const prefix of PRIMARY_FONT_PRELOAD_PREFIXES) {
    const match = files.find(file => file.startsWith(prefix) && file.endsWith('.woff2'));
    if (match) {
      preloads.push(`<link rel="preload" as="font" type="font/woff2" href="/assets/${match}" crossorigin/>`);
    }
  }
  return preloads.join('');
}

async function run() {
  if (!existsSync(templatePath)) {
    throw new Error(`Missing client build template at ${templatePath}`);
  }

  const ssrEntryPath = path.join(ssrDir, 'entry-server.js');
  if (!existsSync(ssrEntryPath)) {
    throw new Error(`Missing SSR bundle at ${ssrEntryPath}`);
  }

  const template = readFileSync(templatePath, 'utf8');
  const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : {};
  const fontPreloads = getFontPreloadLinks();
  const { render, SSG_ROUTES } = await import(pathToFileURL(ssrEntryPath).href);

  const summary = [];

  for (const route of SSG_ROUTES) {
    const { html, meta } = render(route.path);
    const routeEntry = ROUTE_ENTRY_MODULES[route.path];
    const manifestKey = resolveManifestKey(manifest, routeEntry);
    const routeCssFiles = manifestKey ? collectCssForEntry(manifest, manifestKey) : [];
    const routeCssLinks = routeCssFiles
      .filter(cssFile => !template.includes(`/${cssFile}`))
      .map(cssFile => `<link rel="stylesheet" crossorigin href="/${cssFile}"/>`)
      .join('');

    const homePosterPreloads =
      route.path === '/'
        ? '<link rel="preload" as="image" type="image/webp" href="/sequences/01-desk/frame_0001.webp" media="(min-width: 761px)"/><link rel="preload" as="image" type="image/webp" href="/sequences/01-desk/mobile/frame_0001.webp" media="(max-width: 760px)"/>'
        : '';

    const headInject = `${fontPreloads}${homePosterPreloads}${routeCssLinks}<meta name="csr-ssg-route" content="${escapeHtmlAttr(route.path)}"/>`;

    let pageHtml = template
      .replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtmlAttr(meta.title)}</title>`)
      .replace(
        /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/,
        `<meta name="description" content="${escapeHtmlAttr(meta.description)}"/>`,
      )
      .replace('</head>', `${headInject}</head>`)
      .replace('<div id="root"></div>', `<div id="root">${html}</div>`);

    const outPath =
      route.path === '/'
        ? path.join(distDir, 'index.html')
        : path.join(distDir, route.path.slice(1), 'index.html');

    mkdirSync(path.dirname(outPath), { recursive: true });
    writeFileSync(outPath, pageHtml, 'utf8');
    summary.push({
      route: route.path,
      file: path.relative(root, outPath).replace(/\\/g, '/'),
      bytes: Buffer.byteLength(pageHtml, 'utf8'),
      cssLinks: routeCssFiles.length,
    });
  }

  // Emit a tiny network-only prefetch manifest for post-Home idle warming
  // (kept out of index.html so root HTML never references vendor-three).
  const orbitPrefetchAssets = { js: new Set(), css: new Set() };
  for (const routePath of ['/projects', '/members', '/committee']) {
    const manifestKey = resolveManifestKey(manifest, ROUTE_ENTRY_MODULES[routePath]);
    if (manifestKey) collectAssetsForEntry(manifest, manifestKey, new Set(), orbitPrefetchAssets);
  }
  const prefetchPayload = {
    assets: [...orbitPrefetchAssets.css, ...orbitPrefetchAssets.js],
  };
  writeFileSync(path.join(distDir, 'orbit-prefetch-manifest.json'), JSON.stringify(prefetchPayload), 'utf8');

  // Clean temporary SSR bundle directory & Vite manifest metadata before deploy
  rmSync(ssrDir, { recursive: true, force: true });
  rmSync(path.join(distDir, '.vite'), { recursive: true, force: true });

  console.log('\nSSG prerender complete:');
  for (const row of summary) {
    console.log(`  ${row.route.padEnd(15)} -> ${row.file.padEnd(34)} (${(row.bytes / 1024).toFixed(1)} kB, +${row.cssLinks} route CSS)`);
  }
}

run().catch(error => {
  console.error('SSG prerender failed:', error);
  process.exit(1);
});
