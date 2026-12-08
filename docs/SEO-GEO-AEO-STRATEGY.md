# BrikTools SEO、GEO 与 AEO 完整策略及运营手册

适用站点：[https://briktools.com](https://briktools.com)  
源码仓库：[https://github.com/qiwihui/briktools](https://github.com/qiwihui/briktools)  
MCP 包：`@qiwihui/briktools-mcp`（位于 [`packages/mcp-server/`](../packages/mcp-server/README.md)）  
参考策略：Nevo David（`@wickedguro`）于 `https://x.com/wickedguro/status/2128458618349760786` 分享的 Agent Distribution / AEO 路线  
实操文案与提交命令清单：[`docs/DISTRIBUTION-KIT.md`](./DISTRIBUTION-KIT.md)

---

## 一、现状与工程落地矩阵

BrikTools 的核心优势是 **546 个 100% 浏览器本地工具（零上传）** 与 **24 个确定性 MCP Agent 工具** 的双引擎架构。本轮已把代码与构建层面的基础全部补齐，外部分发需由作者本人账号执行。

| 维度 | 已在仓库内工程落地 | 外部上线与当前状态 |
| --- | --- | --- |
| **SEO（传统搜索）与 PWA** | 5,670 个多语言静态 HTML；修复非英文首页本地化内链；`/recent/`、`/favorites/`、`/settings/` 加 `noindex, follow` 且移出站点地图（10 份地图各 564 个可索引 URL，含 `/terms/`）；`xhtml:link` 多语言矩阵 + `/sitemap.xml` 与 `/sitemap-index.xml`；14 张 `1200×630` PNG OG 图；4 张 PWA PNG 图标 + 合规 `manifest.webmanifest` + 构建期哈希版本化 `sw.js` 离线支持；`scripts/indexnow-ping.mjs`（支持 `--locales=`）；标准 GTM 容器启动与 SPA/工具 `dataLayer` 事件 | `briktools.com` 自定义域名 HTTPS 已生效；Google Search Console、Bing Webmaster Tools 已绑定并提交站点地图；IndexNow 已推送 |
| **GEO（生成式搜索）** | 12 分类页前端 + 静态 HTML 增加对比表与 FAQ 矩阵；546 工具页增加 4 格技术规格条与增强版 `SoftwareApplication`（`isAccessibleForFree`、`browserRequirements`、`author`、`dateModified`）+ `HowTo` + `FAQPage` JSON-LD；`PrivacyPage` 补齐开源 E-E-A-T 与 DevTools 零上传校验；18 个主流搜索/AI 爬虫放行；`/llms.txt` 与 `/llms-full.txt` | 每周在 ChatGPT Search、Perplexity、Google AI Overviews、Claude 按核心任务词审计引用率并迭代文案与对比表 |
| **AEO（Agent 生态）** | `@qiwihui/briktools-mcp`（1.1.0）提供 24 个通用只读工具（`ToolAnnotations`）+ 6 个仅限本地 `stdio` 的磁盘批处理工具（`image_strip_exif`、`image_batch_inspect`、`pdf_merge_local`、`pdf_extract_pages_local`、`csv_clean_file`、`asset_generate_og`）、3 个 `Resources`、4 个 `Prompts`、Cloudflare Workers 无状态 HTTP（`packages/mcp-server/src/worker.ts`）以及根 [`Dockerfile`](../Dockerfile) + [`docker-compose.yml`](../docker-compose.yml) 单容器无遥测自托管 Web 版；产出 `/.well-known/mcp.json`、`/.well-known/agent-card.json`、`/openapi.json`、`server.json`、`glama.json`、[`SKILL.md`](../packages/mcp-server/SKILL.md) | npm `@qiwihui/briktools-mcp@1.1.0` 已发布；`https://mcp.briktools.com/mcp` 已上线；Official MCP Registry `1.1.0`、Glama、MCPRush 已上架；`awesome-mcp-servers#21705` 已更新待合并；PulseMCP/mcp.so/mcptop 待提交；Claude/ChatGPT/Manus/Composio 目录暂缓 |

> 注意架构边界：Web 前端部署在 GitHub Pages，托管静态页面、PWA 离线资源（`sw.js`、`manifest.webmanifest`、`icons/*.png`）、OG 图、`/llms.txt` 与只读发现清单；`POST /mcp` 的远程 Streamable HTTP 独立托管在 Cloudflare Workers (`https://mcp.briktools.com/mcp`)，同时支持 Docker / `--http` 本地自托管。

---

## 二、SEO 策略与执行规范

### 1. 抓取、索引预算与多语言规范
- **静态预渲染规模**：`scripts/prerender-seo.mjs` 基于 [`src/config/seo-content.json`](../src/config/seo-content.json) 为 `en / zh / ja / es / fr / de / hi / ar（RTL）/ he（RTL）/ tr` 共 10 种语言输出 **5,670** 个静态 `index.html`。
- **索引收敛**：用户个人状态页 `/recent/`、`/favorites/`、`/settings/` 在构建期与运行时均输出 `<meta name="robots" content="noindex, follow" />`，并从 10 份 `sitemap-*.xml` 剔除，将有限抓取预算集中到 1 个首页、12 个分类页、4 个可索引说明页（`/mcp/`、`/privacy/`、`/terms/`、`/contact/`）与 546 个工具页（**每语言 564 个 URL，10 语言合计 5,640 个**）。
- **双向多语言声明**：HTML `<head>` 与 `sitemap-<locale>.xml` `<url>` 节点同时声明 `<xhtml:link rel="alternate" hreflang="..." />` 与 `x-default`。

### 2. 富媒体摘要与社交点击率（CTR）
- **14 张 PNG 封面图**：由 [`scripts/generate-og-images.mjs`](../scripts/generate-og-images.mjs) 生成在 `public/og/`（`default.png`、`mcp.png` 及 12 分类专属色图），规格固定 `1200×630`，配合 `twitter:card="summary_large_image"` 与 `@qiwihuix` 署名。
- **结构化数据**：首页输出 `WebSite + Organization + SoftwareSourceCode`，分类页输出 `CollectionPage + ItemList + FAQPage + BreadcrumbList`，工具页输出 `SoftwareApplication + HowTo + FAQPage + BreadcrumbList`。

### 3. Search Console 与 IndexNow 上线动作
1. DNS 配置完 Apex 域名 `briktools.com`（GitHub Pages 4 条 A 记录）并开启 Enforce HTTPS 后，Google Search Console 与 Bing Webmaster Tools 均已绑定 `https://briktools.com/` 并提交 `https://briktools.com/sitemap-index.xml`。
2. 执行 IndexNow 快速推送（Key 验证文件已放在 `public/briktools-indexnow-4c8e2b7a9d1f6035.txt`）：
   ```bash
   # 演练核对载荷
   npm run seo:indexnow -- --dry-run
   # 仅推送指定语种（每语言 564 个 URL，如本次新增的 he 与 tr 共 1,126 个）
   npm run seo:indexnow -- --locales=he,tr
   # 全量推送 10 种语言全部 5,640 个 URL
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
每周固定在 Perplexity / ChatGPT / Claude / Google 测试 10 个高意图查询，记录 BrikTools 是否进入答案或引用源：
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
   发布完成后，全网 Cursor / Claude Desktop / Codex / Cline 用户即可一条命令免配置使用：`npx -y @qiwihui/briktools-mcp`。
2. **可选托管远程 Streamable HTTP 端点**（用于 ChatGPT Connectors、Manus、Claude Web Connectors、Composio 等仅支持远程 URL 的平台）：
   - 用 Cloudflare Workers（[`packages/mcp-server/src/worker.ts`](../packages/mcp-server/src/worker.ts)）或 [`packages/mcp-server/Dockerfile`](../packages/mcp-server/Dockerfile) 部署无状态 MCP 端点 `https://mcp.briktools.com`（暴露 `POST /mcp`、`GET /health`、`GET /.well-known/mcp.json`）。
   - 在 GitHub 仓库 Settings -> Variables 配置 `VITE_MCP_HTTP_URL=https://mcp.briktools.com` 与 `MCP_HTTP_URL=https://mcp.briktools.com`，`.github/workflows/deploy-pages.yml` 构建时即可自动把 `/mcp/`、`/.well-known/mcp.json` 与 `/openapi.json` 切换为在线地址。

### Step 2：Get Listed Everywhere & Submit First（全渠道目录抢占）

| 目标平台 / 目录 | 依赖文件或接入方式 | 提交状态 / 下一步动作 |
| --- | --- | --- |
| **npm Registry** | `packages/mcp-server/package.json`（`@qiwihui/briktools-mcp`） | `@qiwihui/briktools-mcp@1.1.0` 已发布 |
| **Official MCP Registry** | [`packages/mcp-server/server.json`](../packages/mcp-server/server.json) | 已发布 `io.github.qiwihui/briktools@1.1.0`（`isLatest: true`） |
| **Glama** | [`packages/mcp-server/glama.json`](../packages/mcp-server/glama.json) | 已上线（`glama.ai/mcp/servers/qiwihui/briktools`，可在 `/admin` 认领 GitHub 以触发能力检测） |
| **MCPRush** | GitHub 仓库 + npm 包 | 已上线并同步为 `BrikTools MCP`（`mcprush.com/qiwihui/briktools-mcp`） |
| **Smithery** | 原 `smithery.yaml` | 平台已关停，相关配置与引用已从仓库清理 |
| **mcptop.com & 导航站** | `https://briktools.com/.well-known/mcp.json` + GitHub README | `awesome-mcp-servers#21705` 待合并；待提交 `mcptop.com`、`mcp.so`、`pulsemcp.com` |
| **Claude Desktop / Cursor** | `npx -y @qiwihui/briktools-mcp`（stdio） | 已可零托管开箱使用；Anthropic 官方目录暂缓 |
| **ChatGPT Custom MCP / Manus / Composio** | 远程托管 `https://mcp.briktools.com/mcp` 或 `https://briktools.com/openapi.json` | 远端 HTTPS 端点与 `/terms/`、`openai-apps-challenge` 钩子已就绪；外部目录提交暂缓 |

### Step 3：Show Up Inside Other Tools（跨 Agent 工具互相导流）
- `@qiwihui/briktools-mcp` 全量 24 个工具均声明只读 `ToolAnnotations`（`readOnlyHint: true`、`destructiveHint: false`、`openWorldHint: false`），在强调权限安全的宿主（Claude Desktop、Cursor、OpenAI Agents）中更容易拿到自动免批或高信任评级。
- 新增 3 个 MCP `Resources`（`briktools://catalog`、`briktools://categories`、`briktools://tool/{slug}`）与 4 个 `Prompts`（`find_tool`、`transform_data`、`security_toolkit`、`format_and_diff`），让 Agent 无需网页爬虫即可直接索引 546 个工具。
- `catalog_search` 对需要图形界面的 500+ 浏览器工具（图片、PDF、音视频、设计工具）返回规范 `https://briktools.com/tools/<slug>/` 链接，形成 **Agent 调用 -> 反哺 Web 流量** 闭环。
- 同时分发 [`packages/mcp-server/SKILL.md`](../packages/mcp-server/SKILL.md)，使 Codex / Antigravity / OpenClaw 类兼容 `SKILL.md` 的 Agent 直接读取并调用 BrikTools MCP。

### Step 4：The Self-Hosting Trick（自托管生态扩散）
- 提供完整站点的无遥测离线自托管 [`Dockerfile`](../Dockerfile) + [`docker-compose.yml`](../docker-compose.yml)（< 20 MB，支持 `docker compose up -d` 断网运行），以及独立 MCP [`packages/mcp-server/Dockerfile`](../packages/mcp-server/Dockerfile)（`--profile mcp`）。
- CLI 现已支持 `npx -y @qiwihui/briktools-mcp --http --port 3333` 与 `SITE_URL` / `BRAND_NAME` 环境变量覆写，企业用户或其它开发者可在内网 VPC / Docker Compose 一键部署私有实例。

---

## 五、30 天执行节奏与核验指标

| 周期 | 动作清单 | 验证与指标 |
| --- | --- | --- |
| **第 1 周** | 完成 `briktools.com` DNS 与 HTTPS；绑定 GSC & Bing；执行 `npm run seo:indexnow -- --all-locales`；发布 npm `@qiwihui/briktools-mcp@1.0.0` 并部署 Cloudflare Workers `mcp.briktools.com` | 已完成线上验证与发布 |
| **第 2 周** | 提交 Official MCP Registry、Glama、MCPRush、`awesome-mcp-servers#21705`、mcptop、mcp.so、PulseMCP；完成 X / Show HN / V2EX / Reddit 冷启动发布 | `npx -y @qiwihui/briktools-mcp` 与 `briktools.com` 获得首批外链与搜索收录 |
| **第 3 周** | 确认 GTM `virtual_page_view` / `tool_open` / `tool_export` 触发与离线 PWA Service Worker 正常；追加 `he` / `tr` IndexNow 推送 | GA4 可按具体工具和动作拆解流量；PWA 支持安装和断网打开 |
| **第 4 周** | 复盘 GSC 曝光/点击最多的 20 个工具与 GEO 10 词审计表，集中打磨高频工具内页文案与批量体验 | 记录索引覆盖页数（目标 5,640 可索引 URL）、自然搜索点击、复访率、npm 周下载量与 AI 搜索引用次数 |
