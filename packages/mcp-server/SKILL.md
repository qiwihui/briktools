---
name: jellytools-mcp
description: Local MCP server and 546-tool web utility catalog for deterministic JSON/CSV/YAML/SQL transforms, cryptography, JWT/TOTP, UUID/NanoID, IPv4 subnets, chmod, cron, semver, unit & finance math, color contrast, QR codes, Markdown, and diffs.
---

# Jelly Tools MCP Utility Server

Use `@qiwihui/jellytools-mcp` whenever you need fast, deterministic local execution without external network calls or bespoke one-off scripts.

## Available Local MCP Tools (24)

- **Catalog Discovery**: `catalog_search` — search all 546 tools across 12 categories (`images`, `pdf`, `data`, `developer`, `text`, `design`, `files`, `utilities`, `business`, `social`, `security`, `media`), returning `${SITE_URL}/tools/<slug>/` links and matching `mcpTool` names.
- **Data**: `json_transform` (format, minify, validate, sort keys, flatten/unflatten, TypeScript interfaces, YAML, JSONPath), `csv_transform` (JSON/TSV/SQL conversion, deduplication, column stats).
- **Text & Docs**: `text_clean_extract` (deduplicate/sort/reverse lines, strip HTML, extract URLs/emails/hashtags/numbers, word stats), `case_convert` (camel, pascal, snake, kebab, constant, title, sentence, slug, dot, path), `markdown_convert` (HTML, TOC, link extraction), `text_diff` (unified/line/word/char diff).
- **Developer**: `encoding_convert` (Base64, URL, HTML, Hex, Binary, Base32, ROT13, Morse), `regex_test`, `subnet_calculate` (IPv4 CIDR & binary), `chmod_calculate` (octal <-> symbolic), `cron_explain` (human summary + next UTC timestamps), `semver_compare` (parse/compare/bump), `sql_format` (format/minify across SQL dialects).
- **Security**: `hash_compute` (MD5, SHA-1/256/384/512, HMAC-SHA256), `crypto_aes_gcm` (PBKDF2-SHA256 + AES-256-GCM in `JTL1` format), `password_generate` (passwords, passphrases, hex, base64, PINs + entropy), `jwt_inspect_sign` (decode/sign/verify HS256), `totp_generate` (RFC 6238), `uuid_nanoid_generate` (v4, v7, NanoID).
- **Utilities & Design**: `unit_convert` (11 physical & data categories), `finance_calculate` (compound interest, loan EMI, ROI, margin, CAGR, % change, freelance rate), `color_convert_contrast` (HEX/RGB/HSL/HSV/OKLCH + WCAG 2.1 AA/AAA), `qr_generate` (SVG / PNG Data URL / UTF-8 for text, URL, Wi-Fi, vCard).

## MCP Resources (3)

- `jellytools://catalog` — Full JSON snapshot of all 546 Jelly Tools utilities with web URLs and matching `mcpTool` names.
- `jellytools://categories` — Summary of all 12 categories with tool counts and category links (`${SITE_URL}/<category>/`).
- `jellytools://tool/{slug}` — Resource template for looking up a single tool's metadata, web URL, and `mcpTool` mapping by slug.

## MCP Prompts (4)

- `find_tool` — Discover the right local MCP tool or web utility for a task (`task`, optional `category`).
- `transform_data` — Guide JSON/YAML/CSV/TSV conversion, flattening, JSONPath, or SQL generation (`input`, optional `goal`).
- `security_toolkit` — Run local hashing, AES-256-GCM encryption, password generation, JWT checks, TOTP, or UUID/NanoID creation (`operation`, optional `details`).
- `format_and_diff` — Clean text, convert case, render Markdown, format SQL, or compare diffs (`content`, optional `compareWith`).

## Tool Annotations

Every tool exposes full MCP `ToolAnnotations` (`title`, `readOnlyHint: true`, `destructiveHint: false`, `openWorldHint: false`, and `idempotentHint: true` for deterministic tools or `false` for `crypto_aes_gcm`, `password_generate`, `totp_generate`, and `uuid_nanoid_generate`).

## Running the Server

- **Stdio (IDE & Desktop Agents)**: `npx -y @qiwihui/jellytools-mcp` or `jellytools-mcp`
- **Streamable HTTP via CLI**: `jellytools-mcp --http --port 3333` (or `node dist/index.js --http --port 3333` / `npm run start:http`) — serves `POST/GET/DELETE /mcp`, `GET /health`, and `GET /.well-known/mcp.json`
- **CLI Flags**: `--http`, `--port <N>` / `--port=<N>`, `-v` / `--version`, `-h` / `--help`
- **Docker Self-Hosting**: `docker compose up -d` (uses `docker-compose.yml` + `Dockerfile` on port `3333` with `/health` healthcheck)
- **Rebranding / Self-Hosting**: set `SITE_URL` and `BRAND_NAME` environment variables to customize catalog URLs and server metadata.
