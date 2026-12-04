import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = path.resolve(__dirname, '..');
const REGISTRY_FILE = path.resolve(PKG_ROOT, '../../src/registry/tools.generated.ts');
const OUT_FILE = path.resolve(PKG_ROOT, 'src/data/catalog.json');

if (!fs.existsSync(REGISTRY_FILE)) {
  console.error(`Registry file not found: ${REGISTRY_FILE}`);
  process.exit(1);
}

const source = fs.readFileSync(REGISTRY_FILE, 'utf8');
const match = source.match(
  /export const TOOLS: ToolDefinition\[\] = (\[[\s\S]*?\n\]);\n\nexport const CATEGORY_LISTINGS/
);

if (!match) {
  console.error('Failed to locate TOOLS array in src/registry/tools.generated.ts');
  process.exit(1);
}

const tools = JSON.parse(match[1]);
const compact = tools.map((t) => ({
  slug: t.slug,
  title: t.title,
  description: t.description,
  primaryCategory: t.primaryCategory,
  categories: t.categories,
  inputTypes: t.inputTypes,
}));

fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
fs.writeFileSync(OUT_FILE, JSON.stringify(compact), 'utf8');
console.log(`Synced ${compact.length} tools to ${path.relative(PKG_ROOT, OUT_FILE)}`);
