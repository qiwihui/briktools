# @qiwihui/jellytools-mcp

Standard **Model Context Protocol (MCP)** server exposing 24 local developer, security, data, text, design, and utility tools plus build-time indexed search over Jelly Tools's 546-tool catalog.

- Zero external API calls: all 24 tools execute locally in Node.js (`>=20`).
- Dual transports: **Stdio** (`jellytools-mcp`) and **Streamable HTTP** (`jellytools-mcp --http --port 3333` exposing `/mcp`, `/health`, `/.well-known/mcp.json`).
- Full MCP primitives: **24 Tools** (with `ToolAnnotations`), **3 Resources**, and **4 Prompts**.
- Rebrand-friendly: override `SITE_URL` and `BRAND_NAME` via environment variables.

## Quick Start

```bash
pnpm install
npm run build
npm run test:mcp
```

## Client Configuration

### Claude Desktop

Add to `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS) or `%APPDATA%\Claude\claude_desktop_config.json` (Windows):

```json
{
  "mcpServers": {
    "jellytools": {
      "command": "node",
      "args": ["/absolute/path/to/jellytools/packages/mcp-server/dist/index.js"],
      "env": {
        "BRAND_NAME": "Jelly Tools",
        "SITE_URL": "https://jellytools.qiwihui.com"
      }
    }
  }
}
```

Once published to npm, replace `command` / `args` with `"command": "npx", "args": ["-y", "@qiwihui/jellytools-mcp"]`.

### Cursor

Add to `.cursor/mcp.json` or `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "jellytools": {
      "command": "node",
      "args": ["/absolute/path/to/jellytools/packages/mcp-server/dist/index.js"]
    }
  }
}
```

Or connect Cursor to a running Streamable HTTP instance:

```json
{
  "mcpServers": {
    "jellytools-http": {
      "url": "http://localhost:3333/mcp"
    }
  }
}
```

### ChatGPT / Remote Streamable HTTP

Start the HTTP server via CLI flags or npm script:

```bash
PORT=3333 SITE_URL=https://jellytools.qiwihui.com BRAND_NAME="Jelly Tools" node dist/index.js --http --port 3333
# or: npm run start:http
```

CLI flags supported by `jellytools-mcp` (`dist/index.js`):
- `--http` — start the Streamable HTTP server instead of stdio
- `--port <N>` / `--port=<N>` — HTTP listen port (default `PORT` env or `3333`; supports `0` for ephemeral OS port)
- `-v`, `--version` — print server name and version
- `-h`, `--help` — show CLI usage

Endpoints exposed:
- `POST /mcp`, `GET /mcp`, `DELETE /mcp` — MCP Streamable HTTP (`StreamableHTTPServerTransport`)
- `GET /health` — liveness & tool/catalog counts
- `GET /.well-known/mcp.json` — MCP discovery manifest (`capabilities`, `tools`, `resources`, `prompts`)

Expose over HTTPS (e.g., Cloudflare Workers via `npm run deploy:cf`, Cloudflare Tunnel, Caddy, or Nginx) and register the live Streamable HTTP endpoint (`https://jellytools-mcp.qiwihui.com/mcp`) in ChatGPT Connectors / Developer Mode or any remote MCP client.

## Cloudflare Workers Deployment

This package includes a zero-FS stateless Cloudflare Worker entrypoint (`src/worker.ts` using `WebStandardStreamableHTTPServerTransport`) and `wrangler.jsonc`:

```bash
cd packages/mcp-server
npm run deploy:cf
# Verifies /health and Streamable HTTP POST /mcp at:
# - https://jellytools-mcp.qiwihui.com/mcp
# - https://jellytools-mcp.qiwihui.workers.dev/mcp
```

## Docker Self-Hosting

Make sure `src/data/catalog.json` is up to date (`npm run build:catalog`), then run with Docker Compose from `packages/mcp-server/`:

```bash
docker compose up -d --build
```

Or build and run directly with Docker:

```bash
docker build -t jellytools-mcp .
docker run -d --name jellytools-mcp -p 3333:3333 \
  -e SITE_URL=https://jellytools.qiwihui.com \
  -e BRAND_NAME="Jelly Tools" \
  jellytools-mcp
```

Verify:

```bash
curl http://localhost:3333/health
curl http://localhost:3333/.well-known/mcp.json
```

## Environment Variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3333` | HTTP server port (`--port <n>` overrides) |
| `SITE_URL` | `https://jellytools.qiwihui.com` | Base URL used by `catalog_search` and discovery metadata |
| `BRAND_NAME` | `Jelly Tools` | Brand label returned in discovery & catalog outputs |
| `MCP_SERVER_NAME` | `@qiwihui/jellytools-mcp` | Reported MCP `serverInfo.name` |

## MCP Capabilities

### 24 Included Tools

All 24 tools publish MCP `ToolAnnotations` with `readOnlyHint: true`, `destructiveHint: false`, `openWorldHint: false`, and `idempotentHint: true` (or `false` for non-deterministic generators/encryption: `crypto_aes_gcm`, `password_generate`, `totp_generate`, `uuid_nanoid_generate`).

1. `catalog_search` — Search all 546 tools by keyword/category with web URL & matching `mcpTool`
2. `json_transform` — `format`, `minify`, `validate`, `sort_keys`, `flatten`, `unflatten`, `to_typescript`, `to_yaml`, `from_yaml`, `jsonpath`
3. `csv_transform` — `to_json`, `from_json`, `to_tsv`, `from_tsv`, `deduplicate`, `stats`, `to_sql`
4. `text_clean_extract` — line dedupe/sort/reverse/remove empty/trim, strip HTML, extract URLs/emails/hashtags/numbers, word stats
5. `case_convert` — `camel`, `pascal`, `snake`, `kebab`, `constant`, `title`, `sentence`, `slug`, `dot`, `path`, `upper`, `lower`, `all`
6. `encoding_convert` — `base64`, `url`, `html`, `hex`, `binary`, `base32`, `rot13`, `morse` (`encode`/`decode`)
7. `regex_test` — test pattern & flags, capture/named groups, replacement preview
8. `hash_compute` — `md5`, `sha1`, `sha256`, `sha384`, `sha512`, `hmac_sha256`
9. `crypto_aes_gcm` — PBKDF2-SHA256 + AES-256-GCM encrypt/decrypt (`JTL1` compact Base64 format)
10. `password_generate` — `password`, `passphrase`, `hex`, `base64`, `pin` + entropy bits
11. `jwt_inspect_sign` — `decode`, `sign` (HS256), `verify` (HS256)
12. `totp_generate` — RFC 6238 Base32 secret -> 6/8-digit code & seconds remaining
13. `uuid_nanoid_generate` — bulk UUID v4, UUID v7, NanoID
14. `unit_convert` — 11 categories (`Length`, `Area`, `Volume`, `Mass`, `Temperature`, `Speed`, `Time`, `Data`, `Pressure`, `Energy`, `Angle`)
15. `finance_calculate` — `compound_interest`, `loan_emi`, `roi`, `profit_margin`, `cagr`, `percentage_change`, `freelance_rate`
16. `subnet_calculate` — IPv4 CIDR network, broadcast, mask, wildcard, usable hosts, binary
17. `chmod_calculate` — octal (`755`) <-> symbolic (`rwxr-xr-x`) + owner/group/public breakdown
18. `cron_explain` — 5-field cron summary + next N UTC ISO timestamps
19. `semver_compare` — parse, compare, bump SemVer 2.0.0 strings
20. `color_convert_contrast` — HEX/RGB/HSL/HSV/OKLCH + WCAG 2.1 contrast ratio & AA/AAA flags
21. `qr_generate` — QR code as SVG, PNG Data URL, or UTF-8 for text, URL, Wi-Fi, vCard
22. `markdown_convert` — `to_html`, `toc`, `extract_links`
23. `text_diff` — unified patch or line/word/char diff
24. `sql_format` — format or minify SQL across multiple dialects

### 3 MCP Resources

- `jellytools://catalog` (`application/json`) — Complete 546-tool catalog snapshot with URLs and `mcpTool` mappings
- `jellytools://categories` (`application/json`) — All 12 categories with tool counts and category links
- `jellytools://tool/{slug}` (`application/json`) — Resource template for single-tool lookup by slug

### 4 MCP Prompts

- `find_tool` (`task`, optional `category`) — Find the best local MCP tool or web utility for a task
- `transform_data` (`input`, optional `goal`) — Transform JSON, YAML, CSV, or TSV data locally
- `security_toolkit` (`operation`, optional `details`) — Run hashing, AES-256-GCM, passwords, JWT, TOTP, or UUID/NanoID
- `format_and_diff` (`content`, optional `compareWith`) — Clean/convert text, render Markdown, format SQL, or diff two inputs

## Registry & Distribution Manifests

- **Official MCP Registry**: `server.json` (`io.github.qiwihui/jellytools`)
- **Smithery**: `smithery.yaml` (`npx -y @qiwihui/jellytools-mcp`)
- **Glama**: `glama.json` (`maintainers: ["qiwihui"]`)
- **Docker Compose**: `docker-compose.yml` (port `3333`, `/health` check)
- **Discovery Manifest**: deploy HTTP server and expose `GET /.well-known/mcp.json` and `GET /health`
- **Skill Discovery**: bundle `SKILL.md` at the package root for agent skill registries
- **Verification**: run `npm run build && npm run test:mcp` before tagging a release to confirm all 24 tools, 3 resources, 4 prompts, tool annotations, and Streamable HTTP endpoints pass end-to-end.

## Glama MCP Server Listing

[![qiwihui/jellytools MCP server](https://glama.ai/mcp/servers/qiwihui/jellytools/badges/score.svg)](https://glama.ai/mcp/servers/qiwihui/jellytools)

Visit the [Glama MCP server listing](https://glama.ai/mcp/servers/qiwihui/jellytools) to browse tools, inspect its score, or test it directly online with [MCP Inspector](https://glama.ai/mcp/inspector).
