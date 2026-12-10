# BrikTools 外部分发与上线操作套件

配合 [`docs/SEO-GEO-AEO-STRATEGY.md`](./SEO-GEO-AEO-STRATEGY.md) 使用。仓库内置文件、单容器离线自托管 Docker 与 `@qiwihui/briktools-mcp@1.1.0` 已就绪，下方提供可直接复制提交的全部命令、清单条目与发布文案。

---

## 一、Official MCP Registry 提交命令

仓库根目录的 [`server.json`](../server.json) 与包目录的 [`packages/mcp-server/server.json`](../packages/mcp-server/server.json) 已按官方 schema（`2025-12-11`）配置：描述长度 89 字符（限制 ≤ 100），带 `"subfolder": "packages/mcp-server"`，并与 `@qiwihui/briktools-mcp@1.1.0` 对齐。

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

| 目录站 | 提交入口 | 当前状态与核心配置 |
| --- | --- | --- |
| **Glama** | `https://glama.ai/mcp/servers/qiwihui/briktools` | 已上线（可在 `/admin` 绑定 GitHub 认领以触发能力检测）。仓库已备 [`glama.json`](../glama.json)（maintainer: `qiwihui`）与 MIT `LICENSE` |
| **MCPRush** | `https://mcprush.com/qiwihui/briktools-mcp` | 已上线并更新为 `BrikTools MCP`（`24` 通用 + `6` 本地工具、`briktools.com`、`mcp.briktools.com/mcp`） |
| **Official MCP Registry** | `io.github.qiwihui/briktools` | 已发布 `1.1.0`（`isLatest: true`） |
| **Smithery** | 已关停 | 原 Smithery 平台已关停，对应配置已移除 |
| **PulseMCP** | `https://www.pulsemcp.com/servers`（Submit） | 待提交：Package `@qiwihui/briktools-mcp`，Homepage `https://briktools.com/mcp/`，HTTP `https://mcp.briktools.com/mcp` |
| **mcp.so** | `https://mcp.so/submit` | 待提交：GitHub `https://github.com/qiwihui/briktools`，npm `@qiwihui/briktools-mcp` |
| **mcptop.com** | `https://mcptop.com` | 待提交：Manifest URL `https://briktools.com/.well-known/mcp.json` |

### 目录通用介绍文案（English）

- **One-liner (≤100 chars)**  
  `24 local dev, data, security, text & utility MCP tools plus search across 546 zero-upload tools.`

- **Short Description**  
  `BrikTools (@qiwihui/briktools-mcp) gives AI agents 24 deterministic, read-only local tools (JSON/CSV/YAML/SQL transforms, AES-256-GCM BKT1, JWT, TOTP, UUID/NanoID, IPv4/IPv6 subnet, chmod, cron, semver, OKLCH/WCAG contrast, SVG/PNG QR codes, Markdown, diffs, unit & finance math) plus catalog_search, 3 MCP Resources, and 4 MCP Prompts across 546 browser utilities.`

- **Install Command (`stdio`)**  
  ```json
  {
    "mcpServers": {
      "briktools": {
        "command": "npx",
        "args": ["-y", "@qiwihui/briktools-mcp"]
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
  `Add BrikTools MCP (@qiwihui/briktools-mcp) under Developer Tools`

- **插入 `README.md` (`### 💻 <a name="developer-tools"></a>Developer Tools`) 的条目**  
  ```markdown
  - [qiwihui/briktools](https://github.com/qiwihui/briktools) [![qiwihui/briktools MCP server](https://glama.ai/mcp/servers/qiwihui/briktools/badges/score.svg)](https://glama.ai/mcp/servers/qiwihui/briktools) 📇 ☁️ 🏠 🍎 🪟 🐧 - Deterministic local & hosted utility MCP server (`@qiwihui/briktools-mcp`) exposing 24 universal read-only tools + 6 stdio-only local-disk batch tools (`image_strip_exif`, `image_batch_inspect`, `pdf_merge_local`, `pdf_extract_pages_local`, `csv_clean_file`, `asset_generate_og`), 3 Resources, and 4 Prompts alongside 546 zero-upload browser tools. `npx -y @qiwihui/briktools-mcp` · Remote: `https://mcp.briktools.com/mcp`
  ```

- **PR 说明正文**  
  ```markdown
  Adds **BrikTools MCP** (`@qiwihui/briktools-mcp`) under **Developer Tools**.

  - **Glama listing:** [`glama.ai/mcp/servers/qiwihui/briktools`](https://glama.ai/mcp/servers/qiwihui/briktools) with MIT [`LICENSE`](https://github.com/qiwihui/briktools/blob/main/LICENSE) and `glama.json` in repository and package roots.
  - **npm package:** [`@qiwihui/briktools-mcp`](https://www.npmjs.com/package/@qiwihui/briktools-mcp) (`npx -y @qiwihui/briktools-mcp`)
  - **Hosted Streamable HTTP:** `https://mcp.briktools.com/mcp` (Cloudflare Workers, `/health`, `/.well-known/mcp.json`), alongside local `stdio` and self-hostable `--http --port 3333`.
  - **Capabilities:** 24 universal deterministic read-only tools (`ToolAnnotations` verified) + 6 stdio-only local-disk batch tools (`image_strip_exif`, `image_batch_inspect`, `pdf_merge_local`, `pdf_extract_pages_local`, `csv_clean_file`, `asset_generate_og`), 3 MCP Resources (`briktools://catalog`, `briktools://categories`, `briktools://tool/{slug}`), 4 Prompts, and search across 546 zero-upload client-side browser tools.
  - **Discovery & Docs:** `https://briktools.com/mcp/` and `https://briktools.com/.well-known/mcp.json`
  ```

---

## 四、远程 Streamable HTTP `/mcp` 部署与 Cloudflare Workers 托管（ChatGPT / Manus / Composio）

已实现无状态 Cloudflare Worker 入口 [`packages/mcp-server/src/worker.ts`](../packages/mcp-server/src/worker.ts) 与 [`packages/mcp-server/wrangler.jsonc`](../packages/mcp-server/wrangler.jsonc)，并已部署上线：
- 生产 Custom Domain：`https://mcp.briktools.com/mcp`（健康检查 `/health`、发现清单 `/.well-known/mcp.json`）
- Workers 默认域名：`https://briktools-mcp.qiwihui.workers.dev/mcp`

### 方案 A：Cloudflare Workers（当前生产使用）
```bash
cd /Users/qiwihui/Development/claws2/analysis2/jellykit/packages/mcp-server
npm run deploy:cf
```

### 方案 B：Docker / Fly.io（可选私有自托管）
已修正 [`packages/mcp-server/Dockerfile`](../packages/mcp-server/Dockerfile)（锁定 `pnpm@8` 匹配锁文件），并预置 [`fly.toml`](../packages/mcp-server/fly.toml)（支持空闲自动停机）与 [`render.yaml`](../packages/mcp-server/render.yaml)。
```bash
cd /Users/qiwihui/Development/claws2/analysis2/jellykit/packages/mcp-server
fly launch --copy-config --no-deploy --name briktools-mcp
fly deploy
curl -sS https://briktools-mcp.fly.dev/health
```

### 方案 B：Google Cloud Run
```bash
cd /Users/qiwihui/Development/claws2/analysis2/jellykit/packages/mcp-server
gcloud run deploy briktools-mcp \
  --source . \
  --platform managed \
  --region asia-east1 \
  --port 3333 \
  --allow-unauthenticated \
  --set-env-vars SITE_URL=https://briktools.com,BRAND_NAME="BrikTools"
```

### 如需更换托管端点后回写站点变量
```bash
gh variable set MCP_HTTP_URL --repo qiwihui/briktools --body "https://mcp.briktools.com"
gh variable set VITE_MCP_HTTP_URL --repo qiwihui/briktools --body "https://mcp.briktools.com"
gh workflow run deploy-pages.yml --repo qiwihui/briktools
```
工作流重跑完成后，`/mcp/`、`/.well-known/mcp.json`、`/.well-known/agent-card.json` 与 `/openapi.json` 会自动切换到最新公网 HTTPS `/mcp` 端点，随后即可直接提交 ChatGPT Connectors / Manus / Composio。

---

## 五、冷启动首发与外链草稿

### 1. X / Twitter (`@qiwihuix`)
> Built **BrikTools** — 546 free utilities (PDF merge/redact, image compression, JSON/CSV, AES-256-GCM, regex, JWT, subnets, audio/video) running 100% locally inside your browser tab. Zero uploads, offline PWA, 12 languages (including RTL Arabic & Hebrew), free forever.
>
> Also ships with an open-source MCP server (local stdio + stateless Cloudflare Workers HTTP):
> `npx -y @qiwihui/briktools-mcp`
>
> Live: https://briktools.com
> Hosted MCP: https://mcp.briktools.com/mcp
> Repo: https://github.com/qiwihui/briktools

### 2. Show HN
- **Title**: `Show HN: BrikTools – 546 offline-first browser tools + local/remote MCP server`
- **Text**:
  > Hey HN, I built BrikTools (https://briktools.com), a collection of 546 client-side tools across 12 categories (PDF, images, CSV/JSON, dev encoders, Web Crypto, audio/video) where files never leave the browser tab.
  >
  > You can verify zero uploads directly in DevTools -> Network: processing runs via Canvas 2D, pdf-lib, locally bundled pdfjs-dist, Web Audio, Web Crypto (AES-256-GCM), and IndexedDB. It installs as a standalone PWA backed by a versioned Service Worker for offline use and supports 12 languages (including RTL Arabic and Hebrew).
  >
  > For coding agents (Claude Desktop, Cursor, Codex), the same core utilities ship as a read-only MIT MCP server on npm (`npx -y @qiwihui/briktools-mcp`) exposing 24 deterministic tools, 3 catalog Resources, and 4 Prompts over stdio, self-hosted HTTP (`--http`), or a stateless Cloudflare Worker endpoint (`https://mcp.briktools.com/mcp`).
  >
  > Repo: https://github.com/qiwihui/briktools — feedback and edge-case bug reports welcome!

### 3. V2EX（分享创造）
- **标题**：`做了一个 546 款工具的纯本地浏览器工具箱 BrikTools（离线 PWA + 开源 MCP Server）`
- **正文要点**：
  - 所有 PDF 合并/脱敏/签章、图片批处理、CSV/JSON、加解密与音视频剪辑 100% 跑在本地浏览器（Canvas 2D / pdf-lib / 本地 pdf.js Worker / Web Crypto / Web Audio），DevTools Network 可自证零上传。
  - 已支持离线 PWA 安装与 Service Worker 缓存，支持包含简中、日、阿（RTL）、希伯来（RTL）、土耳其、葡萄牙语、韩语在内的 12 种语言与浅/深色切换，构建输出 6,804 个静态页面。
  - 提供开源 MCP Server：`npx -y @qiwihui/briktools-mcp`（或远程无状态 Streamable HTTP `https://mcp.briktools.com/mcp`），含 24 个确定性只读工具 + 546 工具目录检索，适合接 Claude Desktop / Cursor / Codex，也可 `--http` Docker 自托管。
  - 在线地址：`https://briktools.com` | GitHub：`https://github.com/qiwihui/briktools`

### 4. Reddit (`r/selfhosted` / `r/webdev`)
- **Title**: `I built an MIT-licensed, zero-upload suite of 546 browser tools + self-hostable MCP server (offline PWA, Docker ready)`
- **Body**:
  > If you want a single lightweight, self-hostable or offline-capable toolbox without server uploads, ads, or file-size paywalls, check out BrikTools (`https://github.com/qiwihui/briktools` / `https://briktools.com`).
  >
  > - **100% client-side:** PDF editing/redaction, batch image compression/conversion, JSON/CSV transforms, AES-256-GCM, and audio/video utilities execute strictly in the browser (verifiable in DevTools Network).
  > - **Offline PWA:** Installable via `manifest.webmanifest` with Service Worker asset caching once loaded.
  > - **12 languages:** English, Chinese, Japanese, Spanish, French, German, Hindi, Arabic (RTL), Hebrew (RTL), Turkish, Portuguese, and Korean.
  > - **MCP ready:** Ships `@qiwihui/briktools-mcp` (MIT) with 24 read-only tools over local `stdio` (`npx -y @qiwihui/briktools-mcp`), Docker/HTTP (`--http`), or hosted stateless Cloudflare Workers (`https://mcp.briktools.com/mcp`).

### 5. GitHub Profile README (`qiwihui/qiwihui`) 实体外链片段
```markdown
- **[BrikTools](https://briktools.com)** ([GitHub](https://github.com/qiwihui/briktools) · [npm](https://www.npmjs.com/package/@qiwihui/briktools-mcp)) — 546 free zero-upload offline-capable browser utilities in 12 languages + 24-tool MCP server (`npx -y @qiwihui/briktools-mcp`).
```

---

## 六、GTM 单页应用触发检查 & 每周 GEO 审计记录表

### GTM `GTM-KBDXRHR6` SPA 路由与交互事件确认
站点已配置标准 GTM 初始化（`gtm.start` + `gtm.js` + `<noscript>`）及路由/工具埋点 [`src/lib/analytics.ts`](../src/lib/analytics.ts)（不记录任何文件名或用户输入内容，仅发送路由、语言与安全扩展名）。请在 Google Tag Manager 控制台确认以下 Custom Event Trigger：
1. **SPA 切页**：新建 Trigger（Custom Event）匹配 `virtual_page_view`（以及首屏默认 `Initialization - All Pages`），对应事件变量 `page_path`、`page_title`、`site_locale`、`page_type`、`tool_slug`、`tool_category`。
2. **核心工具漏斗**：按需为 Custom Event `tool_open`、`tool_export`（含 `output_format`）、`tool_copy`、`tool_favorite` 绑定 GA4 Event Tag，用于统计各工具真实使用量与导出转化率。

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
