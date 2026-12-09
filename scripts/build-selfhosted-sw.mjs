import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const DIST_DIR = path.join(ROOT, 'dist');

function readSiteDescription() {
  const seoContentPath = path.join(ROOT, 'src', 'config', 'seo-content.json');
  if (!fs.existsSync(seoContentPath)) {
    return 'Everything you need, right in your browser. 271 free client-side tools across 12 categories. Your files never leave this device.';
  }
  const seoContent = JSON.parse(fs.readFileSync(seoContentPath, 'utf8'));
  return (
    seoContent?.locales?.en?.siteDescription ||
    'Everything you need, right in your browser. 271 free client-side tools across 12 categories. Your files never leave this device.'
  );
}

function ensureManifest() {
  const manifestPath = path.join(DIST_DIR, 'manifest.webmanifest');
  if (fs.existsSync(manifestPath)) return;

  const manifest = {
    id: '/',
    name: 'BrikTools',
    short_name: 'BrikTools',
    description: readSiteDescription(),
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#f2f5fa',
    theme_color: '#1d4ed8',
    categories: ['utilities', 'productivity', 'developer'],
    icons: [
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };

  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
}

function collectFiles(dirPath, urlPrefix) {
  if (!fs.existsSync(dirPath)) return [];
  const entries = [];
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const fullPath = path.join(dirPath, entry.name);
    const urlPath = `${urlPrefix}/${entry.name}`;
    if (entry.isDirectory()) {
      entries.push(...collectFiles(fullPath, urlPath));
    } else if (entry.isFile() && !entry.name.endsWith('.map')) {
      entries.push({ fullPath, urlPath });
    }
  }
  return entries;
}

if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
  throw new Error(`Missing ${path.join(DIST_DIR, 'index.html')}; run vite build first.`);
}

ensureManifest();

const precacheEntries = [
  { fullPath: path.join(DIST_DIR, 'index.html'), urlPath: '/index.html' },
  { fullPath: path.join(DIST_DIR, 'manifest.webmanifest'), urlPath: '/manifest.webmanifest' },
  ...collectFiles(path.join(DIST_DIR, 'icons'), '/icons'),
  ...collectFiles(path.join(DIST_DIR, 'assets'), '/assets'),
].sort((a, b) => a.urlPath.localeCompare(b.urlPath));

const hash = crypto.createHash('sha256');
for (const entry of precacheEntries) {
  hash.update(entry.urlPath);
  hash.update('\0');
  hash.update(fs.readFileSync(entry.fullPath));
}
const shortHash = hash.digest('hex').slice(0, 10);
const cacheName = `briktools-selfhosted-v-${shortHash}`;
const precacheUrls = precacheEntries.map((entry) => entry.urlPath);

const swSource = `const CACHE_NAME = ${JSON.stringify(cacheName)};
const PRECACHE_URLS = ${JSON.stringify(precacheUrls, null, 2)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('briktools-') && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === '/healthz') return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok && res.type === 'basic') {
            const copy = res.clone();
            event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', copy)));
          }
          return res;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          return (await cache.match('/index.html')) || Response.error();
        })
    );
    return;
  }

  if (
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname === '/manifest.webmanifest'
  ) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const res = await fetch(request);
        if (res.ok && res.type === 'basic') {
          cache.put(request, res.clone());
        }
        return res;
      })
    );
  }
});
`;

fs.writeFileSync(path.join(DIST_DIR, 'sw.js'), swSource, 'utf8');
console.log(`Generated self-hosted sw.js (${cacheName}, ${precacheUrls.length} precached files)`);
