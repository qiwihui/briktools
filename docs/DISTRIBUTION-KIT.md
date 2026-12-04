# Jelly Tools 外部分发与上线操作套件

配合 [`docs/SEO-GEO-AEO-STRATEGY.md`](./SEO-GEO-AEO-STRATEGY.md) 使用。仓库内置文件与 npm 包 `@qiwihui/jellytools-mcp@1.0.0` 均已就绪，下方提供可直接复制提交的全部命令、清单条目与发布文案。

---

## 一、Official MCP Registry 提交命令

仓库根目录的 [`server.json`](../server.json) 与包目录的 [`packages/mcp-server/server.json`](../packages/mcp-server/server.json) 已按官方 schema（`2025-12-11`）修正：描述长度 96 字符（限制 ≤ 100），带 `"subfolder": "packages/mcp-server"`，并与已发布的 `@qiwihui/jellytools-mcp@1.0.0` 对齐。

```bash
# 1. 安装官方 CLI（macOS）
brew install mcp-publisher
# 或使用 npm 全局安装 / 查看最新版本：https://github.com/modelcontextprotocol/registry

# 2. 使用 GitHub 账号登录 io.github.qiwihui 命名空间
mcp-publisher login github

# 3. 校验并发布（确保已将最新 server.json 推到 origin/main）
cd /Users/qiwihui/Development/claws2/analysis2/jellykit
mcp-publisher publish
```

---

## 二、主流 MCP 目录提交模板

| 目录站 | 提交入口 | 核心配置或字段 |
| --- | --- | --- |
| **Glama** | `https://glama.ai/mcp/servers`（Add Server） | Repo `https://github.com/qiwihui/jellytools`，仓库根目录已备 [`glama.json`](../glama.json)（maintainer: `qiwihui`） |
| **Smithery** | `https://smithery.ai/new` | Repo `https://github.com/qiwihui/jellytools`，根目录已备 [`smithery.yaml`](../smithery.yaml)（Base Directory 留空即可） |
| **PulseMCP** | `https://www.pulsemcp.com/servers`（Submit） | Package `@qiwihui/jellytools-mcp`，Homepage `https://jellytools.qiwihui.com/mcp/` |
| **mcp.so** | `https://mcp.so/submit` | GitHub `https://github.com/qiwihui/jellytools`，npm `@qiwihui/jellytools-mcp` |
| **mcptop.com** | `https://mcptop.com` | Manifest URL `https://jellytools.qiwihui.com/.well-known/mcp.json` |

### 目录通用介绍文案（English）

- **One-liner (≤100 chars)**  
  `24 local dev, data, security, text & utility MCP tools plus search across 546 zero-upload tools.`

- **Short Description**  
  `Jelly Tools (@qiwihui/jellytools-mcp) gives AI agents 24 deterministic, read-only local tools (JSON/CSV/YAML/SQL transforms, AES-256-GCM JTL1, JWT, TOTP, UUID/NanoID, IPv4/IPv6 subnet, chmod, cron, semver, OKLCH/WCAG contrast, SVG/PNG QR codes, Markdown, diffs, unit & finance math) plus catalog_search, 3 MCP Resources, and 4 MCP Prompts across 546 browser utilities.`

- **Install Command (`stdio`)**  
  ```json
  {
    "mcpServers": {
      "jellytools": {
        "command": "npx",
        "args": ["-y", "@qiwihui/jellytools-mcp"]
      }
    }
  }
  ```

- **Categories / Tags**  
  `Developer Tools`, `Data Transformation`, `Security`, `Utilities`, `zero-upload`, `stdio`, `streamable-http`, `local-first`

---

## 三、`punkpeye/awesome-mcp-servers` PR 物料

已按目标仓库 `### 💻 Developer Tools` 徽章规范对齐（`📇` TypeScript、`🏠` Local、`🍎`/`🪟`/`🐧` 跨平台）。

- **PR 标题**  
  `Add Jelly Tools MCP (@qiwihui/jellytools-mcp) under Developer Tools`

- **插入 `README.md` (`### 💻 <a name="developer-tools"></a>Developer Tools`) 的条目**  
  ```markdown
  - [qiwihui/jellytools](https://github.com/qiwihui/jellytools) [![qiwihui/jellytools MCP server](https://glama.ai/mcp/servers/qiwihui/jellytools/badges/score.svg)](https://glama.ai/mcp/servers/qiwihui/jellytools) 📇 🏠 🍎 🪟 🐧 - Deterministic local utility MCP server (`@qiwihui/jellytools-mcp`) exposing 24 read-only tools (JSON/CSV/YAML/SQL transforms, AES-GCM, JWT, TOTP, subnets, cron, semver, color contrast, QR codes, diffs, unit & finance math), 3 Resources, and 4 Prompts alongside 546 zero-upload browser tools.
  ```

- **PR 说明正文**  
  ```markdown
  Adds **Jelly Tools MCP** (`@qiwihui/jellytools-mcp`) under **Developer Tools**.

  - **npm:** `https://www.npmjs.com/package/@qiwihui/jellytools-mcp` (`npx -y @qiwihui/jellytools-mcp`)
  - **Discovery & Docs:** `https://jellytools.qiwihui.com/mcp/` & `/.well-known/mcp.json`
  - **Capabilities:** 24 deterministic read-only tools (`ToolAnnotations` verified), 3 Resources (`jellytools://catalog`, `jellytools://categories`, `jellytools://tool/{slug}`), 4 Prompts, and dual `stdio` + self-hostable Streamable HTTP (`--http --port 3333`) transports.
  ```

---

## 四、远程 Streamable HTTP `/mcp` 部署与 Cloudflare Workers 托管（ChatGPT / Manus / Composio）

已实现无状态 Cloudflare Worker 入口 [`packages/mcp-server/src/worker.ts`](../packages/mcp-server/src/worker.ts) 与 [`packages/mcp-server/wrangler.jsonc`](../packages/mcp-server/wrangler.jsonc)，并已部署上线：
- 生产 Custom Domain：`https://jellytools-mcp.qiwihui.com/mcp`（健康检查 `/health`、发现清单 `/.well-known/mcp.json`）
- Workers 默认域名：`https://jellytools-mcp.qiwihui.workers.dev/mcp`

### 方案 A：Cloudflare Workers（当前生产使用）
```bash
cd /Users/qiwihui/Development/claws2/analysis2/jellykit/packages/mcp-server
npm run deploy:cf
```

### 方案 B：Docker / Fly.io（可选私有自托管）
已修正 [`packages/mcp-server/Dockerfile`](../packages/mcp-server/Dockerfile)（锁定 `pnpm@8` 匹配锁文件），并预置 [`fly.toml`](../packages/mcp-server/fly.toml)（支持空闲自动停机）与 [`render.yaml`](../packages/mcp-server/render.yaml)。
```bash
cd /Users/qiwihui/Development/claws2/analysis2/jellykit/packages/mcp-server
fly launch --copy-config --no-deploy --name jellytools-mcp
fly deploy
curl -sS https://jellytools-mcp.fly.dev/health
```

### 方案 B：Google Cloud Run
```bash
cd /Users/qiwihui/Development/claws2/analysis2/jellykit/packages/mcp-server
gcloud run deploy jellytools-mcp \
  --source . \
  --platform managed \
  --region asia-east1 \
  --port 3333 \
  --allow-unauthenticated \
  --set-env-vars SITE_URL=https://jellytools.qiwihui.com,BRAND_NAME="Jelly Tools"
```

### 如需更换托管端点后回写站点变量
```bash
gh variable set MCP_HTTP_URL --repo qiwihui/jellytools --body "https://jellytools-mcp.qiwihui.com"
gh variable set VITE_MCP_HTTP_URL --repo qiwihui/jellytools --body "https://jellytools-mcp.qiwihui.com"
gh workflow run deploy-pages.yml --repo qiwihui/jellytools
```
工作流重跑完成后，`/mcp/`、`/.well-known/mcp.json`、`/.well-known/agent-card.json` 与 `/openapi.json` 会自动切换到最新公网 HTTPS `/mcp` 端点，随后即可直接提交 ChatGPT Connectors / Manus / Composio。

---

## 五、冷启动首发与外链草稿

### 1. X / Twitter (`@qiwihuix`)
> Built **Jelly Tools** — 546 free utilities (PDF merge/redact, image compression, JSON/CSV, AES-256-GCM, regex, JWT, subnets, audio/video) running 100% locally inside your browser tab. Zero uploads, 8 languages, free forever.
>
> Also ships with an open-source MCP server for Claude, Cursor & Codex:
> `npx -y @qiwihui/jellytools-mcp`
>
> Live: https://jellytools.qiwihui.com
> MCP docs: https://jellytools.qiwihui.com/mcp/
> Repo: https://github.com/qiwihui/jellytools

### 2. Show HN
- **Title**: `Show HN: Jelly Tools – 546 zero-upload browser tools + local MCP server`
- **Text**:
  > Hey HN, I built Jelly Tools (https://jellytools.qiwihui.com), a collection of 546 client-side tools across 12 categories (PDF, images, CSV/JSON, dev encoders, Web Crypto, audio/video) where files never leave the browser tab.
  >
  > You can verify zero uploads directly in DevTools → Network: processing runs via Canvas 2D, pdf-lib, locally bundled pdfjs-dist, Web Audio, Web Crypto (AES-256-GCM), and IndexedDB.
  >
  > For coding agents (Claude Desktop, Cursor, Codex), the same core utilities ship as a read-only MIT MCP server on npm (`npx -y @qiwihui/jellytools-mcp`) exposing 24 deterministic tools, 3 catalog Resources, and 4 Prompts over stdio or self-hosted Streamable HTTP (`--http`).
  >
  > Repo: https://github.com/qiwihui/jellytools — feedback and edge-case bug reports welcome!

### 3. V2EX（分享创造）
- **标题**：`做了一个 546 款工具的纯本地浏览器工具箱 Jelly Tools，顺便附带开源 MCP Server`
- **正文要点**：
  - 所有 PDF 合并/脱敏/签章、图片批处理、CSV/JSON、加解密与音视频剪辑 100% 跑在本地浏览器（Canvas 2D / pdf-lib / 本地 pdf.js Worker / Web Crypto / Web Audio），DevTools Network 可自证零上传。
  - 支持包含简繁中、日、阿（RTL）在内的 8 种语言与浅/深色切换，已生成 4,520 个静态页面。
  - 提供独立 MCP Server：`npx -y @qiwihui/jellytools-mcp`，24 个确定性只读工具 + 546 工具目录检索，适合接 Claude Desktop / Cursor / Codex，也可 `--http` Docker 自托管。
  - 在线地址：`https://jellytools.qiwihui.com` | GitHub：`https://github.com/qiwihui/jellytools`

### 4. GitHub Profile README (`qiwihui/qiwihui`) 实体外链片段
```markdown
- **[Jelly Tools](https://jellytools.qiwihui.com)** ([GitHub](https://github.com/qiwihui/jellytools) · [npm](https://www.npmjs.com/package/@qiwihui/jellytools-mcp)) — 546 free zero-upload client-side browser utilities in 8 languages + 24-tool MCP server (`npx -y @qiwihui/jellytools-mcp`).
```

---

## 六、GTM 单页应用触发检查 & 每周 GEO 审计记录表

### GTM `GTM-KBDXRHR6` SPA 路由触发确认
由于站点使用 React Router 浏览器端跳转，仅在 GTM 默认配置 `All Pages` 只会统计首次进站。请在 Google Tag Manager 控制台确认已配置：
1. 新建 Trigger → **History Change**（历史记录更改）。
2. 将 GA4 Pageview / 配置标签同时绑定 `Initialization - All Pages` 与 `History Change`，用 Tag Assistant 预览切换分类和工具页时确认每次 `pushState` 均触发一次 `page_view`。

### 每周 GEO 10 词引用审计记录表

| 日期 | 查询词 | Perplexity | ChatGPT Search | Google AI Overviews | 缺失原因与下步动作 |
| --- | --- | --- | --- | --- | --- |
| YYYY-MM-DD | `free pdf merge without uploading to server` | - | - | - | - |
| YYYY-MM-DD | `json to typescript converter local browser` | - | - | - | - |
| YYYY-MM-DD | `client-side aes-256-gcm encrypt text` | - | - | - | - |
| YYYY-MM-DD | `mcp server for json csv jwt subnet chmod cron` | - | - | - | - |
| YYYY-MM-DD | `batch compress images in browser zip` | - | - | - | - |
| YYYY-MM-DD | `纯浏览器本地 PDF 合并 不上传` | - | - | - | - |
| YYYY-MM-DD | `本地 JSON 转 TypeScript 在线工具` | - | - | - | - |
