import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const MCP_DIR = path.join(ROOT, 'packages', 'mcp-server');

function fail(msg) {
  console.error(`FAIL: ${msg}`);
  process.exit(1);
}

function readJson(filePath) {
  if (!fs.existsSync(filePath)) fail(`Missing file: ${path.relative(ROOT, filePath)}`);
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function readText(filePath) {
  if (!fs.existsSync(filePath)) fail(`Missing file: ${path.relative(ROOT, filePath)}`);
  return fs.readFileSync(filePath, 'utf8');
}

const pkg = readJson(path.join(MCP_DIR, 'package.json'));
const rootServer = readJson(path.join(ROOT, 'server.json'));
const pkgServer = readJson(path.join(MCP_DIR, 'server.json'));
const rootGlama = readJson(path.join(ROOT, 'glama.json'));
const pkgGlama = readJson(path.join(MCP_DIR, 'glama.json'));
const rootSmithery = readText(path.join(ROOT, 'smithery.yaml'));
const pkgSmithery = readText(path.join(MCP_DIR, 'smithery.yaml'));
const dockerfile = readText(path.join(MCP_DIR, 'Dockerfile'));

if (!pkg.mcpName || pkg.mcpName !== pkgServer.name) {
  fail(`mcpName mismatch: package.json=${pkg.mcpName} vs server.json=${pkgServer.name}`);
}

for (const [label, s] of [
  ['server.json', rootServer],
  ['packages/mcp-server/server.json', pkgServer],
]) {
  if (!s.description || s.description.length < 1 || s.description.length > 100) {
    fail(`${label}: description length must be 1..100 (got ${s.description?.length ?? 0})`);
  }
  if (s.version !== pkg.version) {
    fail(`${label}: version ${s.version} != package.json ${pkg.version}`);
  }
  if (!Array.isArray(s.packages) || s.packages.length === 0) {
    fail(`${label}: missing packages array`);
  }
  const npmPkg = s.packages[0];
  if (npmPkg.identifier !== pkg.name || npmPkg.version !== pkg.version) {
    fail(`${label}: package identifier/version mismatch (${npmPkg.identifier}@${npmPkg.version})`);
  }
  if (s.repository?.subfolder !== 'packages/mcp-server') {
    fail(`${label}: repository.subfolder must be "packages/mcp-server"`);
  }
}

if (JSON.stringify(rootServer) !== JSON.stringify(pkgServer)) {
  fail('Root server.json and packages/mcp-server/server.json have drifted out of sync');
}

if (JSON.stringify(rootGlama) !== JSON.stringify(pkgGlama)) {
  fail('Root glama.json and packages/mcp-server/glama.json have drifted out of sync');
}

if (!Array.isArray(pkgGlama.maintainers) || !pkgGlama.maintainers.includes('qiwihui')) {
  fail('glama.json missing maintainer "qiwihui"');
}

if (rootSmithery.trim() !== pkgSmithery.trim()) {
  fail('Root smithery.yaml and packages/mcp-server/smithery.yaml have drifted out of sync');
}

if (!rootSmithery.includes(pkg.name)) {
  fail(`smithery.yaml does not reference ${pkg.name}`);
}

if (!dockerfile.includes('pnpm@8') || dockerfile.includes('pnpm@latest')) {
  fail('packages/mcp-server/Dockerfile must pin pnpm@8 (matching lockfileVersion 6.0)');
}

for (const cloudFile of ['fly.toml', 'render.yaml']) {
  if (!fs.existsSync(path.join(MCP_DIR, cloudFile))) {
    fail(`Missing cloud deploy config: packages/mcp-server/${cloudFile}`);
  }
}

for (const [label, licensePath] of [
  ['LICENSE', path.join(ROOT, 'LICENSE')],
  ['packages/mcp-server/LICENSE', path.join(MCP_DIR, 'LICENSE')],
]) {
  const licenseText = readText(licensePath).trim();
  if (!licenseText) {
    fail(`${label}: LICENSE file must be non-empty`);
  }
}

console.log(
  `PASS: MCP manifests verified (${pkgServer.name}, desc=${pkgServer.description.length}/100 chars, ${pkg.name}@${pkg.version}, pnpm@8 Docker, fly.toml & render.yaml present).`
);
