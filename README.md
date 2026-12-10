# BrikTools

**546 free, zero-upload client-side utilities** across 12 categories, paired with a standard **Model Context Protocol (MCP)** server (`@qiwihui/briktools-mcp`).

Live site: [https://briktools.com](https://briktools.com)

## Highlights

- **100% Browser-Native Processing & Offline PWA:** Images, PDFs, CSV/JSON, developer encoding, cryptography, audio, and video run directly inside the browser via Canvas 2D, `pdf-lib`, `pdfjs-dist`, Web Audio, Web Crypto, and IndexedDB, backed by a versioned Service Worker (`sw.js`) and PWA manifest (`manifest.webmanifest`) for installable offline access. Files never leave your device.
- **12 Languages + Light/Dark Soft Bento UI:** English, 中文, 日本語, Español, Français, Deutsch, हिन्दी, العربية (RTL), עברית (RTL), Türkçe, Português, and 한국어.
- **SEO / GEO / AEO Ready:** Build-time static prerendering outputs 6,804 localized HTML pages with JSON-LD, `hreflang`, `xhtml:link` locale sitemaps (`564` indexable URLs/locale + `noindex, follow` on `/recent/`, `/favorites/`, `/settings/`), 14 generated `1200×630` PNG Open Graph cards (`public/og/`), IndexNow submission (`npm run seo:indexnow`), `robots.txt` (18 bots), `/llms.txt`, `/llms-full.txt`, `/.well-known/mcp.json`, `/.well-known/agent-card.json`, and `/openapi.json`. See [`docs/SEO-GEO-AEO-STRATEGY.md`](./docs/SEO-GEO-AEO-STRATEGY.md).
- **Standard MCP Server (`packages/mcp-server/`):** Exposes 24 read-only annotated tools, 3 MCP Resources, and 4 MCP Prompts over both `stdio` and stateless Streamable HTTP (`https://mcp.briktools.com/mcp`, or self-hosted via `--http --port`), with `server.json`, `glama.json`, `docker-compose.yml`, and `SKILL.md`. See `/mcp/` or [`packages/mcp-server/README.md`](./packages/mcp-server/README.md).

## Development

```bash
pnpm install
npm run og:generate
npm run verify
npm run typecheck
npm run build
npm run verify:seo
npm run seo:indexnow -- --dry-run
npm run preview
```

MCP server tests (stdio + live `--http`):

```bash
cd packages/mcp-server
npm run build && npm run test:mcp
```

## Self-Hosted Offline Docker

Run a telemetry-free, offline-capable single-container edition of BrikTools locally via Docker Compose (default port `8080`, override with `BRIKTOOLS_PORT`):

```bash
docker compose up -d
```

Optionally include the companion MCP HTTP server (default port `3333`, override with `MCP_PORT`):

```bash
docker compose --profile mcp up -d
```

## Glama MCP Server Listing

[![qiwihui/briktools MCP server](https://glama.ai/mcp/servers/qiwihui/briktools/badges/score.svg)](https://glama.ai/mcp/servers/qiwihui/briktools)

Browse `@qiwihui/briktools-mcp` on the [Glama MCP directory](https://glama.ai/mcp/servers/qiwihui/briktools) to inspect all 24 tools, check its quality score, or test the server interactively in [MCP Inspector](https://glama.ai/mcp/inspector) before installing.

## Links

- Author: Qiwihui
- X / Twitter: [@qiwihuix](https://x.com/qiwihuix)
- GitHub: [github.com/qiwihui/briktools](https://github.com/qiwihui/briktools)
- Support: [buymeacoffee.com/qiwihui](https://buymeacoffee.com/qiwihui)
