# BrikTools（briktools.com）品牌脱壳、产品演进、流量获取与变现规划

适用目标域名：[https://briktools.com](https://briktools.com)
现行迁移来源：[https://jellytools.app](https://jellytools.app)
规划制定日期：2026-12-07

---

## 一、项目背景与转型决策

### 1. 当前基线（截至 2026-12-07 实测核对）

- **产品与工程基础。** 现有项目已实现 546 个浏览器本地工具（底层复用 39 套前端引擎）、10 种语言（`en`、`zh`、`ja`、`es`、`fr`、`de`、`hi`、`ar` RTL、`he` RTL、`tr`）、5,660 个静态预渲染 HTML 页面、可安装断网离线 PWA（`sw.js` 与 4 张 PNG 图标），以及无粘滞键的 GTM 第 2 版与 GA4 事件漏斗（`GTM-KBDXRHR6` 对接 `G-YZ4B0YTEFD`）。
- **MCP 分发基础。** 独立开源包已发布至 npm 1.0.1 版本，暴露 24 个只读工具，已上线 Cloudflare Workers 无状态 Streamable HTTP 端点，并被 Official MCP Registry、Glama 和 MCPRush 收录。
- **冷启动流量起点。** GitHub 仓库目前为 0 Stars 与 0 Forks。早期 GA4 显示 159 名活跃用户（其中 158 名为新用户），前 10 个国家中中东及周边 7 个国家合计占 32.7%，冷启动自然权重尚未建立。

### 2. 为什么要脱离 Jelly 品牌并裁剪工具数

- **社区口碑风险。** 原站 `jellykit.site` 近期已凭借「546 个零上传浏览器工具」获得 NDTV Profit、India Today 等媒体传播。继续顶着 `Jelly` 前缀和 `546` 这个特征数字进入 Show HN、Reddit 或 V2EX，极易被评论区直接对照原站并引发负面争议，连累作者主号信誉。
- **知识产权与托管风险。** 英文标题、描述、slug 结构与原站重合度过高时，高曝光社区推流会增加 GitHub 与 GitHub Pages 收到版权投诉的下架风险。
- **英文搜索权重压制。** 原站拥有先发外链和媒体引用权重，同构英文内容会被搜索引擎折叠或判为低优先级重复页面。

### 3. 新品牌与可用资产清单（2026-12-07 实测空闲）

以下标识均已通过官方 RDAP、npm Registry 与 GitHub API 核查空闲（下单购买前请在注册商后台最终确认是否属于注册局溢价词）。

- **品牌名称。** `BrikTools`（呼应模块化卡片界面与可串联的本地处理步骤，与 `Jelly` 彻底区隔）。
- **主站域名。** `https://briktools.com`（建议同步注册 `briktools.app` 做品牌保护并配置 301 跳转至 `briktools.com`）。
- **远端 MCP 子域。** `https://mcp.briktools.com/mcp`（单级子域直接兼容 Cloudflare 免费 Universal SSL）。
- **旧域名承接。** 在 Cloudflare 配置全站 Redirect Rule，将 `https://jellytools.app/*` 永久 301 跳转至 `https://briktools.com/*`。
- **代码仓库。** 启用独立 GitHub 组织或仓库 `https://github.com/briktools/briktools`（或迁至个人名下 `briktools` 新仓库，避免 URL 出现旧名）。
- **npm 包名。** `@qiwihui/briktools-mcp` 或 `briktools-mcp`（`briktools` 与 `briktools-mcp` 实测均未被占用）。
- **本地存储与导出前缀。** `storagePrefix: 'briktools'`、`dbName: 'briktools-local-v1'`、`exportPrefix: 'briktools-'`。

---

## 二、品牌脱壳与技术迁移清单

### 1. 仓库内核心改动面

- **品牌与站点配置。** 更新 [src/config/brand.ts](../src/config/brand.ts)、[index.html](../index.html)、[src/config/seo-content.json](../src/config/seo-content.json) 与 [src/shell/LibraryPages.tsx](../src/shell/LibraryPages.tsx) 中的产品名、域名、仓库地址、作者公开链接、OG/Twitter 元信息与服务条款。
- **多语言与工具文案。** 更新 [src/i18n/translations.ts](../src/i18n/translations.ts) 与 [src/i18n/toolsI18n.ts](../src/i18n/toolsI18n.ts) 中的品牌词与重写后的工具文案。
- **构建与校验脚本。** 更新 [scripts/prerender-seo.mjs](../scripts/prerender-seo.mjs)、[scripts/generate-og-images.mjs](../scripts/generate-og-images.mjs)、[scripts/generate-pwa-icons.mjs](../scripts/generate-pwa-icons.mjs)（重绘 `public/og/` 与 `public/icons/` 为 BrikTools 视觉标识）、[scripts/verify-registry.mjs](../scripts/verify-registry.mjs)、[scripts/verify-i18n.mjs](../scripts/verify-i18n.mjs)、[scripts/verify-seo.mjs](../scripts/verify-seo.mjs)（将旧品牌残余纳入失败门禁）、[scripts/verify-mcp-manifests.mjs](../scripts/verify-mcp-manifests.mjs) 与 [scripts/indexnow-ping.mjs](../scripts/indexnow-ping.mjs)。
- **部署与 MCP 子包。** 更新 [.github/workflows/deploy-pages.yml](../.github/workflows/deploy-pages.yml) 的环境变量与 `CNAME`，以及 [packages/mcp-server](../packages/mcp-server) 下的 `package.json`、`server.json`、`glama.json`、`wrangler.jsonc`、`SKILL.md` 与测试脚本。

### 2. 外部基础设施与渠道切换

1. 在 Cloudflare Registrar 或 Porkbun 购买 `briktools.com`（可选搭配 `briktools.app`）。
2. 为新域配置 GitHub Pages 4 条 A 记录与 `CNAME` 强制 HTTPS，Cloudflare Workers 绑定 `mcp.briktools.com`。
3. 配置 `jellytools.app` 到 `briktools.com` 的路径保留 301 重定向。
4. 在 Google Search Console 与 Bing Webmaster Tools 新增 `https://briktools.com/` 属性、提交新站点地图并执行域名变更通知，替换 `public/` 下的新 IndexNow Key 文件。
5. 更新 GA4 数据流域名设置，确认 GTM 容器 `GTM-KBDXRHR6` 的来源域名校验无需改动或同步放行 `briktools.com`。
6. 发布新版 npm 包并更新 Official MCP Registry、Glama、MCPRush 与 `punkpeye/awesome-mcp-servers#21705`。

---

## 三、工具列表大减法（546 裁至约 120 至 160 个核心工具）

核对 [tools.generated.ts](../src/registry/tools.generated.ts) 可见，现行 546 个工具底层只对应 39 套前端引擎，存在大量按单个参数拆分出来的薄页面。为集中搜索引擎抓取预算、彻底摆脱 `546` 指纹并集中研发精力，第一阶段执行合并与裁剪，将公开工具数量收敛到 **120 至 160 个高意图工具**（10 语言合计约 1,300 至 1,700 个高密度静态页）。

### 1. 按现有引擎实测分布的裁剪与合并方案

| 现有引擎（源码实测） | 当前数量 | 目标数量 | 处理方式与判断依据 |
| --- | --- | --- | --- |
| `formula-calculator` | 56 | 8 至 10 | 删除与本地隐私处理无关的泛生活与数学公式页，仅保留字节换算、百分比/税率/毛利率、屏幕 DPI/宽高比等高频计算。 |
| `case-unicode-text` | 22 | 2 | 将 camelCase、snake_case、kebab-case 等单向小页合并进「命名风格批量转换器」与「Unicode 与符号规范化」2 个工作台。 |
| `http-url-network` | 21 | 6 | 保留 URL 解析清洗、HTTP 状态速查、MIME 查询、IP 子网/CIDR、Curl 转 Fetch 等实用开发者工具，合并零碎查表页。 |
| `text-cleaner-extractor` | 21 | 4 | 合并为文本清洗、去重排序、正则与实体提取（URL/邮箱/数字）、行级处理 4 个综合页面。 |
| `image-effects` | 23 | 3 | 合并灰度、复古、模糊、锐化等单滤镜页面到「图片调色与滤镜工坊」「像素打码与脱敏」「透明底与边框处理」。 |
| `image-inspect-assets` | 20 | 6 | 保留 EXIF 查看与批量清除 GPS 元数据、主色板提取、图片尺寸检测、图标切图，合并同类小工具。 |
| `encoding-bytes` | 17 | 4 | Base64、URL、HTML 实体、Hex/Binary 改为双向编解码一体页，删掉单向拆分页。 |
| `json-studio` 与 `csv-studio` | 33 | 8 | 各保留格式化校验、结构对比与清理、JSON/YAML/TS 类型互转、CSV 与 SQL 互转 4 个核心入口。 |
| `word-markdown-suite` | 18 | 4 | 收敛为 Markdown 预览与 HTML 互转、字数与可读性统计、Diff 文本对比、大纲目录提取。 |
| `social-image-maker` 与 `social-text-tools` | 17 | 4 | 合并各平台尺寸裁剪到统一的「社媒封面尺寸工坊」与「文案字数与换行检查」。 |
| **四大核心保留支柱**（`pdf-*`、`image-convert-compress`/`geometry`/`annotate`、`photo-editor`、`code-format`/`dev-ref`/`regex`/`crypto`/`password`、`audio`/`video`/`zip`/`invoice`/`color`/`qr`） | 318 | 80 至 100 | 保留高频刚需工具与可合并的 PDF 组装（合并/拆分/压缩/加密/脱敏/签章）、图片压缩格式转换、音视频本地处理、加密认证（AES-GCM/Hash/JWT/TOTP/密钥）与发票收据生成。 |

### 2. 彻底重写英文核心元数据与补齐内部操作本地化

- **英文文案全量重写。** 为保留下来的 120 至 160 个工具重新编写英文 `title`、`description`、`answerSummary`、使用步骤和常见问题，并结合真实使用任务重写长尾标题（例如不上传服务器给合同 PDF 涂黑脱敏、本地批量清除照片 GPS 位置信息），消除与 `jellykit.site` 的文本重复。
- **高频工具内部 UI 真正多语言化。** 根据上线后前两周 GA4 的 `tool_open` 与 `tool_export` 排行，选出前 30 个真实高频工具，将引擎内部的上传区提示、参数标签、按钮与报错文案全部接入 10 语言词典，改变目前只有外壳翻译而操作区仍为英文的半成品状态。

---

## 四、三个差异化产品能力（口碑与付费基础）

单靠静态工具合集难以形成口碑与付费转化。BrikTools 围绕「模块化本地处理」投入以下三项直接对应传播和商业化的能力。

### 1. 单容器离线 Docker 自托管版

- **交付形态。** 基于 Alpine 与 Nginx 提供小于 50MB 的单一容器镜像（内含静态前端、离线资源与可选本地 MCP HTTP 进程），完全不依赖外网 CDN、外链字体或第三方脚本。
- **隐私硬保证。** 通过环境变量开关默认在自托管容器内关闭 GTM 与 GA4 统计代码，支持企业内网或个人 NAS 完全断网运行，一条 `docker compose up` 启动。
- **传播作用。** 这是 `r/selfhosted`、Hacker News 与公司 IT 部门最容易自发点赞和星标开源项目的核心特征。

### 2. Brik Pipelines（多步本地批处理流水线）

- **产品形态。** 紧扣 BrikTools「按块拼装工作流」的品牌含义，将现有前端本地引擎串联为可拖拽或选配的多步批处理链条，并把常用组合保存为浏览器本地预设（IndexedDB）。
- **首批 4 条高频流水线。**
  1. 图片隐私与资产优化链：批量读取多图，清除 EXIF 与 GPS 信息，统一缩放到目标尺寸，压缩并转为 WebP，打包下载 ZIP。
  2. PDF 归档与脱敏链：多份 PDF 合并排序，指定页涂黑脱敏或加水印，无损压缩并导出。
  3. 数据清洗与入库链：读取混乱 CSV，去重、去空行并规范字段名，导出为清洗后 CSV、JSON 或 SQL INSERT。
  4. 设计素材批量导出链：批量给截图加圆角阴影背景或文字水印，按预设分辨率批量导出。
- **商业边界。** 单步单文件在线工具永久免费无限制；多文件批处理队列上限与复杂流水线预设自然区分出后续付费桌面 Pro 版的价值。

### 3. 面向本地磁盘文件的 MCP 批处理工具

- **补全纯文本 MCP 的不足。** 现有 24 个 MCP 工具集中在文本编解码与公式计算，编程 Agent 往往可用几行脚本替代。
- **新增磁盘文件批处理能力（仅本地 `stdio` 模式生效）。** 新增 5 至 6 个直接读写本机工作目录文件的确定性工具，例如 `image_batch_optimize`、`image_strip_exif`、`pdf_merge_local`、`pdf_extract_text`、`csv_clean_file`、`asset_generate_og`，配套 [SKILL.md](../packages/mcp-server/SKILL.md) 让 Cursor 与 Claude Code 用户在构建前端资产和整理文档时持续调用。

---

## 五、流量获取与外链执行方案

### 1. 明确跳过的外部 MCP 目录

以下目录已确认不投入时间与预算：

- `Smithery`（平台已关停）。
- `mcp.so`（需要付费提交）。
- `mcptop.com`（目前不支持提交）。
- `PulseMCP`（目前暂停提交）。

继续保留并同步新品牌信息的免费有效资产为：npm Registry、Official MCP Registry、Glama、MCPRush 以及 `punkpeye/awesome-mcp-servers` 的现有 PR 通道。

### 2. 四条可执行流量渠道

1. **脱壳并上线差异化能力后的社区冷启动。** 等新品牌 `BrikTools`、约 150 个重构工具、单容器离线 Docker 和首批 4 条 Brik Pipelines 全部就绪后，统一在 **Show HN**、**Reddit（`r/selfhosted`、`r/opensource`、`r/webdev`、`r/ClaudeAI`）**、**V2EX（分享创造）** 与 **X（`@qiwihuix`）** 发布，同时提交 `awesome-selfhosted` 与 `awesome-privacy` 清单 PR。所有首发帖只主打「MIT 开源离线自托管、多步本地批处理流水线与本地文件 MCP」，绝不提「546 个工具」。
2. **用工程实践长文换取自然外链。** 撰写 3 至 5 篇实操技术文章发布在 Dev.to、Hashnode、掘金、知乎和个人独立博客，主题包括内网无外网 Docker 隐私工具箱搭建实践、浏览器多步批处理压图与去 EXIF 的内存优化、用本地 MCP 自动化优化仓库前端图片资产。全程不点名攻击其他在线站，文末自然附 `briktools.com` 与开源仓库链接。
3. **高意图隐私长尾与非英语蓝海 SEO。** 页面从 5,660 页收敛至约 1,500 页后，集中提升每页结构化信息与实测案例深度。同时围绕已出现自然线索的阿拉伯语（`ar`）、希伯来语（`he`）、土耳其语（`tr`）以及中文、日语、西语，投递当地免费实用工具与开发者合集网站外链，错开竞争最激烈的英文大词。
4. **索引与数据闭环维护。** 每次批量重写或新增专题页后，使用 `indexnow-ping.mjs` 定向推送变更语种；每周核对 GSC「已抓取但未编入索引」页数与 GA4 各工具 `tool_export` 转化率，果断下线长期无曝光也无使用的薄页。

---

## 六、变现路径与低成本需求验证

核心底线为：网页端所有基础单文件工具保持免费、免登录、无展示广告弹窗、默认零上传零追踪。按变现确定性与对口碑影响排序如下。

| 优先级 | 商业方案 | 目标人群与交付物 | 定价参考（估算） |
| --- | --- | --- | --- |
| **第一优先级** | **团队与企业内网自托管商业授权** | 面向律所、财务审计、外贸、医疗与研发团队。提供去品牌白标、SSO/OIDC 集成、彻底剔除所有遥测脚本的离线 Docker 部署包、离线更新包与技术支持，站点单独设立 `/self-hosted` 介绍页。 | \$299 至 \$999 每年，按团队授权。成交 3 至 5 家客户即超过十万月 PV 展示广告收入，且完全不影响免费用户口碑。 |
| **第二优先级** | **本地离线桌面 Pro 版（一次性买断）** | 针对反感按月订阅、需要突破浏览器标签页内存限制的重度用户与开发者。基于 Tauri 打包为 macOS/Windows/Linux 原生离线应用，提供无限批处理队列、超大文件处理、无限自定义 Brik Pipelines 预设与命令行工具，通过 Lemon Squeezy 或 Paddle 收款。 | \$19 至 \$29 一次性买断。 |
| **第三优先级（仅当月 PV 达 10 万以上）** | **隐私友好广告或关联产品导流** | 仅在英文与开发类页面接入无追踪脚本的开发者广告（如 EthicalAds 或 Carbon Ads），或在高频垂直工具页底部推荐作者自有付费微产品。前期严禁接入低单价通用弹窗广告，避免破坏隐私口碑与修改隐私声明。 | 英文开发者流量 eCPM 约 \$2 至 \$5；非欧美泛工具流量单价较低，前期不值得透支信任。 |

### 先验证、后写付费代码的门禁动作

在投入开发桌面端封装或 SSO 计费系统之前，先在站内部署两个轻量级真实意图采集点，运行 2 至 4 周：

1. 在 `/self-hosted` 页面提供 Docker 快速部署命令，同时放置「企业白标、SSO 与技术支持咨询」极简表单（记录团队规模与所需工具场景）。
2. 在 Brik Pipelines 批量工作流页面，针对大文件本地处理与无限预设放一个「离线桌面 Pro 版早鸟候补登记」按钮。

两周后对比两侧真实留资数量与有效询盘率，哪条路线真实转化更高，就优先投入开发哪一款付费交付物。

---

## 七、6 周分阶段实施路线与验收门禁

| 阶段 | 时间 | 核心工作 | 阶段完成门禁（达标再进入下一阶段） |
| --- | --- | --- | --- |
| **Phase 0 定盘与购域** | 第 1 天 | 购买 `briktools.com`（可选 `briktools.app`），建新 GitHub 仓库或组织，生成新图标与新 IndexNow Key。 | 域名 DNS 与 HTTPS 生效，`jellytools.app` 301 规则就绪。 |
| **Phase 1 脱壳与大减法** | 第 1 至 2 周 | 全仓替换品牌为 `BrikTools`；546 页裁剪合并为约 120 至 160 核心工具；重写全套英文元数据与 FAQ；将排名前 30 个高频工具内部操作界面完整翻译至 10 种语言。 | 全套校验脚本通过（禁止任何旧品牌残留）；GSC/Bing 切至新站点地图并推送 IndexNow；英文核心工具无原站文案重合。 |
| **Phase 2 差异化能力落地** | 第 3 周 | 构建并发布小于 50MB 的单容器离线 Docker 镜像（无 CDN、无遥测）；上线首批 4 条 Brik Pipelines 本地批处理工作流；本地 `stdio` MCP 新增 5 至 6 个磁盘文件批处理工具。 | 断网环境下 Docker 容器与 PWA 均可独立运行；多步批处理链与本地磁盘 MCP 工具实测通过。 |
| **Phase 3 干净冷启动** | 第 4 周 | 同步新版 npm、Official MCP Registry、Glama、MCPRush 与 `awesome-mcp-servers` PR；发布 Show HN、Reddit、V2EX、X，提交 `awesome-selfhosted` / `awesome-privacy` PR，并发表前 2 篇技术长文。 | 无同质化质疑；外部自然反链数与 GitHub Star 破零并开始增长；GA4 正常收到 `tool_open` / `tool_export` 数据。 |
| **Phase 4 数据聚焦与付费验证** | 第 5 至 6 周 | 拉取 GSC 索引覆盖报告与 GA4 单工具导出排行，继续下线零表现页并加深 Top 20 页；上线 `/self-hosted` 企业咨询入口与「桌面 Pro 候补」登记。 | 依据前 6 周真实流量、留资和企业询盘数据，正式立项开发企业授权包或 Tauri 桌面 Pro 版。 |
