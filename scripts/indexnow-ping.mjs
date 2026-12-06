import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const DIST_DIR = path.join(ROOT, 'dist');
const SITE_URL = (process.env.SITE_URL || process.env.VITE_SITE_URL || 'https://jellytools.app').replace(/\/+$/, '');
const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow';
const BATCH_SIZE = 10000;

const seoContent = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'src', 'config', 'seo-content.json'), 'utf8')
);
const INDEXNOW_KEY = seoContent.indexNowKey || 'jellytools-indexnow-9f4e2a7c1b8d3e60';

function extractLocs(xml) {
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim());
}

function chunkArray(arr, size) {
  const chunks = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}

async function main() {
  const rawArgs = process.argv.slice(2);
  const args = new Set(rawArgs);
  const dryRun = args.has('--dry-run');
  const allLocales = args.has('--all-locales');
  const localesArg = rawArgs.find((a) => a.startsWith('--locales='));

  if (allLocales && localesArg) {
    throw new Error('Cannot combine --all-locales with --locales=...');
  }

  const keyFileName = `${INDEXNOW_KEY}.txt`;
  const keyFilePath = path.join(DIST_DIR, keyFileName);
  if (!fs.existsSync(keyFilePath)) {
    throw new Error(`Missing IndexNow key file: ${keyFilePath}. Run build or prerender-seo.mjs first.`);
  }
  const keyText = fs.readFileSync(keyFilePath, 'utf8').trim();
  if (keyText !== INDEXNOW_KEY) {
    throw new Error(`IndexNow key file mismatch in ${keyFilePath}: expected "${INDEXNOW_KEY}", got "${keyText}".`);
  }

  let sitemapFiles;
  if (allLocales) {
    sitemapFiles = fs
      .readdirSync(DIST_DIR)
      .filter((name) => /^sitemap-[a-z]{2}\.xml$/.test(name))
      .sort();
    if (sitemapFiles.length === 0) {
      throw new Error(`No locale sitemap-*.xml files found in ${DIST_DIR}`);
    }
  } else if (localesArg) {
    const requested = localesArg
      .slice('--locales='.length)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (requested.length === 0) {
      throw new Error('Empty --locales= argument. Provide comma-separated 2-letter locale codes, e.g. --locales=he,tr');
    }
    sitemapFiles = [];
    for (const code of requested) {
      if (!/^[a-z]{2}$/.test(code)) {
        throw new Error(`Invalid locale code "${code}" in --locales=`);
      }
      const file = `sitemap-${code}.xml`;
      if (!fs.existsSync(path.join(DIST_DIR, file))) {
        throw new Error(`Missing ${path.join(DIST_DIR, file)}`);
      }
      sitemapFiles.push(file);
    }
  } else {
    const defaultSitemap = 'sitemap-en.xml';
    if (!fs.existsSync(path.join(DIST_DIR, defaultSitemap))) {
      throw new Error(`Missing ${path.join(DIST_DIR, defaultSitemap)}`);
    }
    sitemapFiles = [defaultSitemap];
  }

  const urlSet = new Set();
  for (const file of sitemapFiles) {
    const xml = fs.readFileSync(path.join(DIST_DIR, file), 'utf8');
    for (const url of extractLocs(xml)) {
      urlSet.add(url);
    }
  }
  const urlList = Array.from(urlSet);
  if (urlList.length === 0) {
    throw new Error('No URLs found in selected sitemap(s).');
  }

  const host = new URL(SITE_URL).hostname;
  const keyLocation = `${SITE_URL}/${keyFileName}`;
  const batches = chunkArray(urlList, BATCH_SIZE);

  if (dryRun) {
    console.log('IndexNow dry-run summary:');
    console.log(`  host: ${host}`);
    console.log(`  keyLocation: ${keyLocation}`);
    console.log(`  sitemaps: ${sitemapFiles.join(', ')}`);
    console.log(`  urlCount: ${urlList.length}`);
    console.log(`  batchCount: ${batches.length}`);
    console.log('  sampleUrls:');
    for (const sample of urlList.slice(0, 5)) {
      console.log(`    - ${sample}`);
    }
    return;
  }

  for (let i = 0; i < batches.length; i++) {
    const batch = batches[i];
    const payload = {
      host,
      key: INDEXNOW_KEY,
      keyLocation,
      urlList: batch,
    };
    const res = await fetch(INDEXNOW_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify(payload),
    });
    const bodyText = await res.text();
    if (!res.ok) {
      throw new Error(`IndexNow batch ${i + 1}/${batches.length} failed (${res.status}): ${bodyText}`);
    }
    console.log(`IndexNow batch ${i + 1}/${batches.length} accepted (${res.status}) for ${batch.length} URLs.`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
