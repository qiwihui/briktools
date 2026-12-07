---
name: briktools-mcp
description: Local MCP server and 546-tool web utility catalog exposing 24 universal read-only tools across stdio and Streamable HTTP plus 6 stdio-only local disk batch tools for image inspection, EXIF stripping, PDF merge and extraction, CSV cleaning, and Open Graph SVG generation.
---

# BrikTools MCP utility server

Use `@qiwihui/briktools-mcp` for deterministic local execution without external network calls or one-off scripts.

## Universal read-only MCP tools (24, stdio + Streamable HTTP)

- **Catalog Discovery**: `catalog_search` searches all 546 tools across 12 categories (`images`, `pdf`, `data`, `developer`, `text`, `design`, `files`, `utilities`, `business`, `social`, `security`, `media`), returning `${SITE_URL}/tools/<slug>/` links and matching `mcpTool` names.
- **Data**: `json_transform` (format, minify, validate, sort keys, flatten/unflatten, TypeScript interfaces, YAML, JSONPath), `csv_transform` (JSON/TSV/SQL conversion, deduplication, column stats).
- **Text & Docs**: `text_clean_extract` (deduplicate/sort/reverse lines, strip HTML, extract URLs/emails/hashtags/numbers, word stats), `case_convert` (camel, pascal, snake, kebab, constant, title, sentence, slug, dot, path), `markdown_convert` (HTML, TOC, link extraction), `text_diff` (unified/line/word/char diff).
- **Developer**: `encoding_convert` (Base64, URL, HTML, Hex, Binary, Base32, ROT13, Morse), `regex_test`, `subnet_calculate` (IPv4 CIDR & binary), `chmod_calculate` (octal <-> symbolic), `cron_explain` (human summary + next UTC timestamps), `semver_compare` (parse/compare/bump), `sql_format` (format/minify across SQL dialects).
- **Security**: `hash_compute` (MD5, SHA-1/256/384/512, HMAC-SHA256), `crypto_aes_gcm` (PBKDF2-SHA256 + AES-256-GCM in `BKT1` format), `password_generate` (passwords, passphrases, hex, base64, PINs + entropy), `jwt_inspect_sign` (decode/sign/verify HS256), `totp_generate` (RFC 6238), `uuid_nanoid_generate` (v4, v7, NanoID).
- **Utilities & Design**: `unit_convert` (11 physical & data categories), `finance_calculate` (compound interest, loan EMI, ROI, margin, CAGR, % change, freelance rate), `color_convert_contrast` (HEX/RGB/HSL/HSV/OKLCH + WCAG 2.1 AA/AAA), `qr_generate` (SVG / PNG Data URL / UTF-8 for text, URL, Wi-Fi, vCard).

## Local disk batch MCP tools (6, stdio only)

These 6 tools operate on local files and directories and are registered only on the `stdio` transport (not exposed over Streamable HTTP or Cloudflare Workers). All write operations default to non-destructive behavior (`overwrite: false`), writing to `outputPath` or generated sidecar files unless `overwrite: true` is passed.

- **Images**:
  - `image_strip_exif`: Losslessly strip JPEG `APP1`-`APP15` and `COM` segments and PNG `tEXt`, `zTXt`, `iTXt`, `eXIf`, and `tIME` chunks from a file or directory (`recursive`, `overwrite`, `outputPath`).
  - `image_batch_inspect`: Inspect local PNG, JPEG, WebP, GIF, and SVG files or directories for dimensions, format, byte size, and metadata chunks, flagging files exceeding `maxWidth` or `maxBytes`.
- **PDFs**:
  - `pdf_merge_local`: Merge 2 or more local PDFs with optional per-input 1-based `pageRanges` (e.g. `"1-2,4"`) and optional `stripMetadata` to `outputPath`.
  - `pdf_extract_pages_local`: Inspect a local PDF (page count, dimensions, title, metadata) and optionally write selected `pageRanges` (with optional `stripMetadata`) to `outputPath` or a `.extracted.pdf` sidecar.
- **CSV & Assets**:
  - `csv_clean_file`: Parse a local CSV or TSV file, trim cell whitespace, normalize headers (`snake_case`, `camelCase`, `keep`), drop empty rows, deduplicate by full row or `dedupeColumn`, and write `csv`, `json`, or `sql` (`INSERT INTO`) to `outputPath`.
  - `asset_generate_og`: Write a deterministic `1200x630` Open Graph SVG card (`title`, optional `subtitle`, `badge`, `footer`, `theme`: `light`, `dark`, `blueprint`) with XML escaping to `outputPath`.

## MCP resources (3)

- `briktools://catalog`: Full JSON snapshot of all 546 BrikTools utilities with web URLs and matching `mcpTool` names.
- `briktools://categories`: Summary of all 12 categories with tool counts and category links (`${SITE_URL}/<category>/`).
- `briktools://tool/{slug}`: Resource template for looking up a single tool's metadata, web URL, and `mcpTool` mapping by slug.

## MCP prompts (4)

- `find_tool`: Discover the right local MCP tool or web utility for a task (`task`, optional `category`).
- `transform_data`: Guide JSON/YAML/CSV/TSV conversion, flattening, JSONPath, or SQL generation (`input`, optional `goal`).
- `security_toolkit`: Run local hashing, AES-256-GCM encryption, password generation, JWT checks, TOTP, or UUID/NanoID creation (`operation`, optional `details`).
- `format_and_diff`: Clean text, convert case, render Markdown, format SQL, or compare diffs (`content`, optional `compareWith`).

## Tool annotations

Every tool publishes MCP `ToolAnnotations` (`title`, `readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint: false`):

- The 24 universal tools set `readOnlyHint: true` and `destructiveHint: false` (`idempotentHint: false` for `crypto_aes_gcm`, `password_generate`, `totp_generate`, and `uuid_nanoid_generate`).
- `image_batch_inspect` sets `readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`.
- `image_strip_exif` sets `readOnlyHint: false`, `destructiveHint: true`, `idempotentHint: true`.
- `pdf_merge_local`, `pdf_extract_pages_local`, `csv_clean_file`, and `asset_generate_og` set `readOnlyHint: false`, `destructiveHint: false`, `idempotentHint: true`.

## Running the server

- **Stdio (IDE & Desktop Agents, 30 tools)**: `npx -y @qiwihui/briktools-mcp` or `briktools-mcp`
- **Streamable HTTP via CLI (24 universal tools)**: `briktools-mcp --http --port 3333` (or `node dist/index.js --http --port 3333` / `npm run start:http`), serving `POST/GET/DELETE /mcp`, `GET /health`, and `GET /.well-known/mcp.json`
- **CLI Flags**: `--http`, `--port <N>` / `--port=<N>`, `-v` / `--version`, `-h` / `--help`
- **Docker Self-Hosting**: `docker compose up -d` (uses `docker-compose.yml` + `Dockerfile` on port `3333` with `/health` healthcheck)
- **Rebranding / Self-Hosting**: set `SITE_URL` and `BRAND_NAME` environment variables to customize catalog URLs and server metadata.
