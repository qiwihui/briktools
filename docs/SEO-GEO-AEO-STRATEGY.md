# Jelly Tools SEO、GEO 与 AEO 完整策略及运营手册

适用站点：[https://jellytools.app](https://jellytools.app)  
源码仓库：[https://github.com/qiwihui/jellytools](https://github.com/qiwihui/jellytools)  
MCP 包：`@qiwihui/jellytools-mcp`（位于 [`packages/mcp-server/`](../packages/mcp-server/README.md)）  
参考策略：Nevo David（`@wickedguro`）于 `https://x.com/wickedguro/status/2128458618349760786` 分享的 Agent Distribution / AEO 路线  
实操文案与提交命令清单：[`docs/DISTRIBUTION-KIT.md`](./DISTRIBUTION-KIT.md)

---

## 一、现状与工程落地矩阵

Jelly Tools 的核心优势是 **546 个 100% 浏览器本地工具（零上传）** 与 **24 个确定性 MCP Agent 工具** 的双引擎架构。本轮已把代码与构建层面的基础全部补齐，外部分发需由作者本人账号执行。

| 维度 | 已在仓库内工程落地（本次完成） | 需人工账号执行（外部分发） |
| --- | --- | --- |
| **SEO（传统搜索）** | 4,520 个多语言静态 HTML；修复非英文首页本地化内链；`/recent/`、`/favorites/`、`/settings/` 加 `noindex, follow` 且移出站点地图（8 份地图各 562 个可索引 URL）；`xhtml:link` 多语言矩阵 + `/sitemap.xml` 与 `/sitemap-index.xml`；14 张 `1200×630` PNG OG 图；`scripts/indexnow-ping.mjs` | Google Search Console、Bing Webmaster Tools 绑定与站点地图提交；部署后首次执行 `npm run seo:indexnow` |
| **GEO（生成式搜索）** | 12 分类页前端 + 静态 HTML 增加对比表与 FAQ 矩阵；546 工具页增加 4 格技术规格条与增强版 `SoftwareApplication`（`isAccessibleForFree`、`browserRequirements`、`author`、`dateModified`）+ `HowTo` + `FAQPage` JSON-LD；`PrivacyPage` 补齐开源 E-E-A-T 与 DevTools 零上传校验；18 个主流搜索/AI 爬虫放行；`/llms.txt` 与 `/llms-full.txt` | 每周在 ChatGPT Search、Perplexity、Google AI Overviews、Claude 按核心任务词审计引用率并迭代文案与对比表 |
| **AEO（Agent 生态）** | `@qiwihui/jellytools-mcp` 补全 24 工具只读 `ToolAnnotations`、3 个 `Resources`、4 个 `Prompts`、可工作的 `--http --port` CLI 入口；产出 `/.well-known/mcp.json`、`/.well-known/agent-card.json`、`/openapi.json`、`server.json`、`smithery.yaml`、`glama.json`、`docker-compose.yml`、[`SKILL.md`](../packages/mcp-server/SKILL.md)；`/mcp/` 页面如实区分 GitHub Pages 静态托管与自托管 HTTP | `npm publish --access public`；Cloud Run / Fly.io 部署无状态 `/mcp` HTTP 端点（可选在 GitHub Actions 注入 `VITE_MCP_HTTP_URL` / `MCP_HTTP_URL`）；提交 Smithery、Glama、Official MCP Registry、mcptop、Claude/ChatGPT Connectors、Composio 等目录 |

> 注意架构边界：当前站点部署在 GitHub Pages，只能托管静态资源（HTML、OG PNG、`/llms.txt`、`/.well-known/mcp.json`、`/.well-known/agent-card.json`、`/openapi.json`）。`POST /mcp` 的远程 Streamable HTTP 需要单独部署 [`packages/mcp-server/Dockerfile`](../packages/mcp-server/Dockerfile) 或 `docker-compose.yml`；未配置 `VITE_MCP_HTTP_URL` / `MCP_HTTP_URL` 时，网页与清单统一如实指向自托管地址 `http://localhost:3333/mcp`，避免误导远程 Agent 调用静态域名。

---

## 二、SEO 策略与执行规范

### 1. 抓取、索引预算与多语言规范
- **静态预渲染规模**：`scripts/prerender-seo.mjs` 基于 [`src/config/seo-content.json`](../src/config/seo-content.json) 为 `en / zh / ja / es / fr / de / hi / ar`（RTL）8 种语言输出共 **4,520** 个静态 `index.html`。
- **索引收敛**：用户个人状态页 `/recent/`、`/favorites/`、`/settings/` 在构建期与运行时均输出 `<meta name="robots" content="noindex, follow" />`，并从 8 份 `sitemap-*.xml` 剔除，将有限抓取预算集中到 1 个首页、12 个分类页、3 个可索引说明页（`/mcp/`、`/privacy/`、`/contact/`）与 546 个工具页（**每语言 562 个 URL，8 语言合计 4,496 个**）。
- **双向多语言声明**：HTML `<head>` 与 `sitemap-<locale>.xml` `<url>` 节点同时声明 `<xhtml:link rel="alternate" hreflang="..." />` 与 `x-default`。

### 2. 富媒体摘要与社交点击率（CTR）
- **14 张 PNG 封面图**：由 [`scripts/generate-og-images.mjs`](../scripts/generate-og-images.mjs) 生成在 `public/og/`（`default.png`、`mcp.png` 及 12 分类专属色图），规格固定 `1200×630`，配合 `twitter:card="summary_large_image"` 与 `@qiwihuix` 署名。
- **结构化数据**：首页输出 `WebSite + Organization + SoftwareSourceCode`，分类页输出 `CollectionPage + ItemList + FAQPage + BreadcrumbList`，工具页输出 `SoftwareApplication + HowTo + FAQPage + BreadcrumbList`。

### 3. Search Console 与 IndexNow 上线动作
1. DNS 配置完 Apex 域名 `jellytools.app`（Cloudflare A 记录指向 GitHub Pages IP `185.199.108.153`~`111.153` 或 CNAME Flattening -> `qiwihui.github.io`）并在 GitHub Pages 开启 Enforce HTTPS 后，登录 Google Search Console 添加资源 `https://jellytools.app/` 并提交 `https://jellytools.app/sitemap-index.xml`（同时兼容 `/sitemap.xml`）。
2. 在 Bing Webmaster Tools 导入 GSC 属性并提交相同站点地图。
3. 执行 IndexNow 快速推送（Key 验证文件已放在 `public/jellytools-indexnow-9f4e2a7c1b8d3e60.txt`）：
   ```bash
   # 先演练核对载荷
   npm run seo:indexnow -- --dry-run
   # 确认站点与 TLS 已生效后，首次全量推送英文 562 个 URL（或加 --all-locales 推送全部 4,496 个）
   npm run seo:indexnow
   npm run seo:indexnow -- --all-locales
   ```

---

## 三、GEO（Generative Engine Optimization）策略

AI 搜索引擎（Perplexity、ChatGPT Search、Claude Search、Google AI Overviews）优先抓取“可直接引用的事实、明确比较表格、技术参数与可验证来源”。

### 1. 站点内 GEO 三层结构
1. **12 分类对比枢纽（Comparison Hubs）**：[`src/shell/CategoryPage.tsx`](../src/shell/CategoryPage.tsx) 与静态预渲染 HTML 均包含该分类的摘要、浏览器技术栈说明、**任务—推荐工具—支持格式—MCP 对应工具** 对比表，以及 3 条分类级高频 FAQ，直接命中“best free client-side PDF merge without upload / browser JSON to TypeScript tool”类长尾提问。
2. **工具页 Answer-First 规格条**：[`src/shell/ToolPage.tsx`](../src/shell/ToolPage.tsx) 在工具下方输出概览、支持格式标签、4 格技术规格（`100% Client-Side`、`Zero Upload`、`Free · No Account`、`MCP Tool`）、使用步骤与 FAQ，降低 LLM 提取关键参数的歧义。
3. **E-E-A-T 与可验证信任**：[`src/shell/LibraryPages.tsx`](../src/shell/LibraryPages.tsx) 中的 `/privacy/` 给出开源仓库链接、维护者 `Qiwihui` 与 2 步 DevTools Network 验证法；`robots.txt` 显式放行 18 个搜索与 AI 爬虫（`Googlebot`, `Bingbot`, `Applebot`, `Applebot-Extended`, `OAI-SearchBot`, `ChatGPT-User`, `GPTBot`, `ClaudeBot`, `Claude-Web`, `Claude-SearchBot`, `anthropic-ai`, `PerplexityBot`, `Perplexity-User`, `Google-Extended`, `DuckAssistBot`, `Meta-ExternalAgent`, `cohere-ai`, `YouBot`）。

### 2. 机器可读 Markdown 入口
- `/llms.txt`：高信噪比站点综述、架构与零上传边界说明、引用规范、全部 24 个 MCP 工具表与 12 个分类入口。
- `/llms-full.txt`：全量 546 个工具的结构化目录，含规范 URL、分类、支持格式与对应 `mcpTool` 映射。

### 3. 每周 GEO 引用审计 SOP
每周固定在 Perplexity / ChatGPT / Claude / Google 测试 10 个高意图查询，记录 Jelly Tools 是否进入答案或引用源：
- 英文测试词示例：`free pdf merge without uploading to server`、`json to typescript converter local browser`、`client-side aes-256-gcm encrypt text`、`mcp server for json csv jwt subnet chmod cron`、`batch compress images in browser zip`
- 中文测试词示例：`纯浏览器本地 PDF 合并 不上传`、`本地 JSON 转 TypeScript 在线工具`、`前端开源工具箱 MCP Server`
- 每次审计后若某词未被引用，优先补充对应分类 `seo-content.json` 的 `comparisonRows` 与 `faqs` 精确问答，重新构建后跑一次 IndexNow。

---

## 四、AEO（Agent Engine Optimization）四步执行手册

对照 `@wickedguro` 实战打法，将 **工具本身** 直接做成 AI Agent 可发现、可安装、可编排的标准协议产物：

### Step 1：先让外部世界“可执行”（Publish + Self/Cloud HTTP）
1. **发布 npm 包**（由 Chris 登录后执行）：
   ```bash
   cd packages/mcp-server
   npm run build && npm run test:mcp
   npm publish --access public
   ```
   发布完成后，全网 Cursor / Claude Desktop / Codex / Cline 用户即可一条命令免配置使用：`npx -y @qiwihui/jellytools-mcp`。
2. **可选托管远程 Streamable HTTP 端点**（用于 ChatGPT Connectors、Manus、Claude Web Connectors、Composio 等仅支持远程 URL 的平台）：
   - 用 Cloudflare Workers（[`packages/mcp-server/src/worker.ts`](../packages/mcp-server/src/worker.ts)）或 [`packages/mcp-server/Dockerfile`](../packages/mcp-server/Dockerfile) 部署无状态 MCP 端点 `https://mcp.jellytools.app`（暴露 `POST /mcp`、`GET /health`、`GET /.well-known/mcp.json`）。
   - 在 GitHub 仓库 Settings -> Variables 配置 `VITE_MCP_HTTP_URL=https://mcp.jellytools.app` 与 `MCP_HTTP_URL=https://mcp.jellytools.app`，`.github/workflows/deploy-pages.yml` 构建时即可自动把 `/mcp/`、`/.well-known/mcp.json` 与 `/openapi.json` 切换为在线地址。

### Step 2：Get Listed Everywhere & Submit First（全渠道目录抢占）

| 目标平台 / 目录 | 依赖文件或接入方式 | 提交状态 / 下一步动作 |
| --- | --- | --- |
| **npm Registry** | `packages/mcp-server/package.json`（`@qiwihui/jellytools-mcp`） | 本地已就绪，待执行 `npm publish --access public` |
| **Official MCP Registry** | [`packages/mcp-server/server.json`](../packages/mcp-server/server.json) | 通过 `mcp-publisher` 提交 `io.github.qiwihui/jellytools` |
| **Smithery** | [`packages/mcp-server/smithery.yaml`](../packages/mcp-server/smithery.yaml) | 连接 `github.com/qiwihui/jellytools` 提交目录索引 |
| **Glama** | [`packages/mcp-server/glama.json`](../packages/mcp-server/glama.json) | 在 `glama.ai/mcp/servers` 提交仓库并认领 maintainer `qiwihui` |
| **mcptop.com & 导航站** | `https://jellytools.app/.well-known/mcp.json` + GitHub README | 提交到 `mcptop.com`、`mcp.so`、`pulsemcp.com`、`awesome-mcp-servers` PR |
| **Claude Desktop / Cursor** | `npx -y @qiwihui/jellytools-mcp`（stdio） | npm 发布后即可零托管开箱使用；准备官方 Anthropic Verified Connector 申请 |
| **ChatGPT Custom MCP / GPT Actions** | 远程托管 `https://mcp.jellytools.app/mcp` 或 `https://jellytools.app/openapi.json` | 在 ChatGPT Connectors / Actions 绑定线上 HTTPS MCP 端点 |
| **Manus / Composio / A2A** | `/.well-known/agent-card.json`、`/.well-known/mcp.json` | 远程端点上线后向 Manus / Composio / Vercel Agent Integrations 申请上架 |

### Step 3：Show Up Inside Other Tools（跨 Agent 工具互相导流）
- `@qiwihui/jellytools-mcp` 全量 24 个工具均声明只读 `ToolAnnotations`（`readOnlyHint: true`、`destructiveHint: false`、`openWorldHint: false`），在强调权限安全的宿主（Claude Desktop、Cursor、OpenAI Agents）中更容易拿到自动免批或高信任评级。
- 新增 3 个 MCP `Resources`（`jellytools://catalog`、`jellytools://categories`、`jellytools://tool/{slug}`）与 4 个 `Prompts`（`find_tool`、`transform_data`、`security_toolkit`、`format_and_diff`），让 Agent 无需网页爬虫即可直接索引 546 个工具。
- `catalog_search` 对需要图形界面的 500+ 浏览器工具（图片、PDF、音视频、设计工具）返回规范 `https://jellytools.app/tools/<slug>/` 链接，形成 **Agent 调用 -> 反哺 Web 流量** 闭环。
- 同时分发 [`packages/mcp-server/SKILL.md`](../packages/mcp-server/SKILL.md)，使 Codex / Antigravity / OpenClaw 类兼容 `SKILL.md` 的 Agent 直接读取并调用 Jelly Tools MCP。

### Step 4：The Self-Hosting Trick（自托管生态扩散）
- 提供 [`packages/mcp-server/Dockerfile`](../packages/mcp-server/Dockerfile) 与 [`packages/mcp-server/docker-compose.yml`](../packages/mcp-server/docker-compose.yml)。
- CLI 现已支持 `npx -y @qiwihui/jellytools-mcp --http --port 3333` 与 `SITE_URL` / `BRAND_NAME` 环境变量覆写，企业用户或其它开发者可在内网 VPC / Docker Compose 一键部署私有实例。

---

## 五、30 天执行节奏与核验指标

| 周期 | 动作清单 | 验证与指标 |
| --- | --- | --- |
| **第 1 周** | 完成 `jellytools.app` DNS 与 HTTPS；绑定 GSC & Bing；执行 `npm run seo:indexnow -- --all-locales`；执行 `npm publish --access public` | GSC 站点地图状态成功；`curl -I https://jellytools.app/.well-known/mcp.json` 与 `/openapi.json` 返回 200 |
| **第 2 周** | 提交 Official MCP Registry、Smithery、Glama、mcptop、mcp.so、awesome-mcp-servers PR | `npx -y @qiwihui/jellytools-mcp` 有外部安装与下载量；目录页可搜到 `@qiwihui/jellytools-mcp` |
| **第 3 周** | 如需接入 ChatGPT/Manus，上线远程 HTTP `/mcp` 容器并在仓库注入 `VITE_MCP_HTTP_URL` 重建 Pages；在 X `@qiwihuix` 发布功能与 MCP 使用示例 | `https://mcp.../health` 正常返回 200；Web `/mcp/` 页面显示在线 HTTPS 接入地址 |
| **第 4 周** | 复盘 GSC 曝光/点击最多的 10 个工具与 GEO 10 词审计表，迭代高潜力分类 FAQ 与示例文案 | 记录索引覆盖页数（目标接近 4,496 可索引 URL）、自然搜索点击、npm 周下载量与 AI 搜索引用次数 |
