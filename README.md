# Jelly Tools

**546 free, zero-upload client-side utilities** across 12 categories, paired with a standard **Model Context Protocol (MCP)** server (`@qiwihui/jellytools-mcp`).

Live site: [https://jellytools.qiwihui.com](https://jellytools.qiwihui.com)

## Highlights

- **100% Browser-Native Processing:** Images, PDFs, CSV/JSON, developer encoding, cryptography, audio, and video run directly inside the browser via Canvas 2D, `pdf-lib`, `pdfjs-dist`, Web Audio, Web Crypto, and IndexedDB. Files never leave your device.
- **8 Languages + Light/Dark Soft Bento UI:** English, 中文, 日本語, Español, Français, Deutsch, हिन्दी, and العربية (RTL).
- **SEO / GEO / AEO Ready:** Build-time static prerendering outputs 4,520 localized HTML pages with JSON-LD, `hreflang`, `sitemap-index.xml`, `robots.txt`, `/llms.txt`, `/llms-full.txt`, and `/.well-known/mcp.json`.
- **Standard MCP Server (`packages/mcp-server/`):** Exposes 24 deterministic tools over both `stdio` and Streamable HTTP (`/mcp`). See `/mcp/` or [`packages/mcp-server/README.md`](./packages/mcp-server/README.md).

## Development

```bash
pnpm install
npm run verify
npm run typecheck
npm run build
npm run verify:seo
npm run preview
```

## Links

- Author: Qiwihui
- X / Twitter: [@qiwihuix](https://x.com/qiwihuix)
- GitHub: [github.com/qiwihui/jellytools](https://github.com/qiwihui/jellytools)
- Support: [buymeacoffee.com/qiwihui](https://buymeacoffee.com/qiwihui)
