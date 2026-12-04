import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bot,
  Container,
  ExternalLink,
  FileCode2,
  Globe,
  Search,
  Server,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { BrutalTabs, CodeOutput, CopyButton } from '../components/ui';
import { BRAND } from '../config/brand';
import { localePath } from '../i18n/translations';
import { TOOLS } from '../registry';
import { useApp } from '../store/AppContext';
import { useDocumentMeta } from './useDocumentMeta';

interface McpToolEntry {
  name: string;
  category: string;
  description: string;
  params: string;
  exampleSlug: string;
}

export const MCP_TOOL_CATALOG: McpToolEntry[] = [
  {
    name: 'json_transform',
    category: 'Data',
    description: 'Format, minify, validate, sort keys, flatten/unflatten, query JSONPath, convert YAML ⇄ JSON, and infer TypeScript types.',
    params: 'input, operation (format|minify|validate|sort|flatten|unflatten|yaml|ts|sql), path?',
    exampleSlug: 'json-studio',
  },
  {
    name: 'csv_transform',
    category: 'Data',
    description: 'Parse, clean, filter, deduplicate, summarize columns, and convert CSV/TSV to JSON or SQL INSERT statements.',
    params: 'input, operation (parse|clean|stats|dedupe|to_json|to_tsv|to_sql), delimiter?',
    exampleSlug: 'csv-studio',
  },
  {
    name: 'text_clean_extract',
    category: 'Text',
    description: 'Trim whitespace, deduplicate or sort lines, strip HTML, extract URLs/emails/numbers, and compute word/reading stats.',
    params: 'text, operation (clean|dedupe|sort|strip_html|extract_urls|extract_emails|stats)',
    exampleSlug: 'text-cleaner',
  },
  {
    name: 'case_convert',
    category: 'Text',
    description: 'Convert strings across camelCase, PascalCase, snake_case, kebab-case, CONSTANT_CASE, Title Case, and URL slugs.',
    params: 'text, targetCase (camel|pascal|snake|kebab|constant|dot|path|title|sentence|slug)',
    exampleSlug: 'case-converter',
  },
  {
    name: 'encoding_convert',
    category: 'Developer',
    description: 'UTF-8 safe encode/decode for Base64, Base32, URL percent-encoding, HTML entities, Hex, Binary, Octal, and ROT13.',
    params: 'input, codec (base64|base32|url|html|hex|binary|octal|rot13), direction (encode|decode)',
    exampleSlug: 'base64',
  },
  {
    name: 'regex_test',
    category: 'Developer',
    description: 'Evaluate regular expressions with g/i/m/s/u flags, return match offsets, capture groups, splits, or escaped literals.',
    params: 'pattern, text, flags?, operation (match|split|replace|escape), replacement?',
    exampleSlug: 'regex-tester',
  },
  {
    name: 'hash_compute',
    category: 'Security',
    description: 'Compute cryptographic digests (SHA-256, SHA-384, SHA-512, SHA-1) and HMAC-SHA256 signatures using Web Crypto.',
    params: 'input, algorithm (SHA-256|SHA-384|SHA-512|SHA-1), hmacKey?, encoding (hex|base64)',
    exampleSlug: 'hash-generator',
  },
  {
    name: 'crypto_aes_gcm',
    category: 'Security',
    description: 'Authenticated AES-256-GCM encryption and decryption with PBKDF2-SHA256 key derivation and random IV/salt.',
    params: 'mode (encrypt|decrypt), payload, passphrase, iterations?',
    exampleSlug: 'encrypt-text',
  },
  {
    name: 'password_generate',
    category: 'Security',
    description: 'Generate CSPRNG passwords, passphrases, hex tokens, Base64 secrets, and PINs with entropy bit estimation.',
    params: 'type (password|passphrase|hex|base64|pin), length?, count?, symbols?',
    exampleSlug: 'password-generator',
  },
  {
    name: 'jwt_inspect_sign',
    category: 'Developer',
    description: 'Decode JWT headers and claims, check exp/nbf timestamps, and sign or verify HS256/HS384/HS512 tokens.',
    params: 'operation (decode|sign|verify), token?, payload?, secret?, alg?',
    exampleSlug: 'jwt-decoder',
  },
  {
    name: 'totp_generate',
    category: 'Security',
    description: 'Generate RFC 6238 time-based one-time passwords (TOTP) from Base32 secrets with remaining TTL seconds.',
    params: 'secret, digits (6|8), period (30), algorithm (SHA-1|SHA-256)',
    exampleSlug: 'totp-generator',
  },
  {
    name: 'uuid_nanoid_generate',
    category: 'Developer',
    description: 'Generate cryptographically random UUID v4, timestamp-ordered UUID v7, or custom-alphabet NanoID batches.',
    params: 'format (uuidv4|uuidv7|nanoid), count?, size?, alphabet?',
    exampleSlug: 'uuid-generator',
  },
  {
    name: 'unit_convert',
    category: 'Utilities',
    description: 'Convert length, mass, temperature, speed, area, volume, and SI/IEC byte units with exact factor tables.',
    params: 'category (length|mass|temperature|speed|area|volume|bytes), value, from, to',
    exampleSlug: 'unit-converter',
  },
  {
    name: 'finance_calculate',
    category: 'Utilities',
    description: 'Compute compound/simple interest, loan EMI, mortgage, CAGR, ROI, profit margin, markup, VAT, and percentage math.',
    params: 'formula (compound|loan|cagr|roi|margin|vat|percent_change|rule72), inputs',
    exampleSlug: 'compound-interest',
  },
  {
    name: 'subnet_calculate',
    category: 'Developer',
    description: 'Calculate IPv4/IPv6 CIDR network address, broadcast, netmask, wildcard, usable host range, and subnet splits.',
    params: 'cidr, operation (inspect|split|range_to_cidr), prefixLength?',
    exampleSlug: 'subnet-calculator',
  },
  {
    name: 'chmod_calculate',
    category: 'Developer',
    description: 'Convert Unix file permissions between octal (e.g. 0755), symbolic (rwxr-xr-x), and owner/group/other flags.',
    params: 'input (octal or symbolic string)',
    exampleSlug: 'chmod-calculator',
  },
  {
    name: 'cron_explain',
    category: 'Developer',
    description: 'Parse 5-field cron expressions into plain-English schedules and compute upcoming UTC execution timestamps.',
    params: 'expression, count?, fromIso?',
    exampleSlug: 'cron-helper',
  },
  {
    name: 'semver_compare',
    category: 'Developer',
    description: 'Parse Semantic Versioning 2.0.0 strings, compare precedence, increment major/minor/patch, and test ranges.',
    params: 'versionA, versionB?, range?, bump?',
    exampleSlug: 'semver-calculator',
  },
  {
    name: 'color_convert_contrast',
    category: 'Design',
    description: 'Convert HEX/RGB/HSL/OKLCH colors, generate harmonious palettes, and test WCAG 2.1 AA/AAA contrast ratios.',
    params: 'color, backgroundColor?, paletteMode?',
    exampleSlug: 'color-tools',
  },
  {
    name: 'qr_generate',
    category: 'Utilities',
    description: 'Render QR codes as SVG markup or PNG data URLs for URLs, plain text, Wi-Fi credentials, and vCards.',
    params: 'content, format (svg|png_data_url), errorCorrection (L|M|Q|H)',
    exampleSlug: 'qr-generator',
  },
  {
    name: 'markdown_convert',
    category: 'Text',
    description: 'Convert Markdown ⇄ HTML, extract headings table of contents, extract links, and normalize Markdown spacing.',
    params: 'input, operation (to_html|to_markdown|toc|links|format)',
    exampleSlug: 'markdown-editor',
  },
  {
    name: 'text_diff',
    category: 'Text',
    description: 'Compute unified patches, line-by-line additions/removals, or structural JSON diffs between two inputs.',
    params: 'left, right, mode (lines|words|unified|json)',
    exampleSlug: 'text-diff',
  },
  {
    name: 'sql_format',
    category: 'Developer',
    description: 'Format or minify SQL across PostgreSQL, MySQL, SQLite, BigQuery, and T-SQL, or generate INSERT / IN clauses.',
    params: 'sql, dialect?, operation (format|minify|in_clause)',
    exampleSlug: 'sql-formatter',
  },
  {
    name: 'catalog_search',
    category: 'Discovery',
    description: `Search all 546 ${BRAND.name} browser tools by keyword, category, or input format and retrieve canonical tool URLs.`,
    params: 'query, category?, inputType?, limit?',
    exampleSlug: 'photo-editor',
  },
];

type ClientConfigId = 'claude' | 'cursor' | 'chatgpt' | 'manus';

export const McpPage: React.FC = () => {
  const { settings } = useApp();
  const locale = settings.locale;
  const [activeClient, setActiveClient] = useState<ClientConfigId>('claude');
  const [query, setQuery] = useState('');

  useDocumentMeta({
    title: `MCP Server & AI Agent Integration — ${BRAND.name}`,
    description: `Connect Claude Desktop, Cursor, ChatGPT, and Manus to ${BRAND.name}'s 24 zero-upload MCP tools via local stdio (${BRAND.mcpNpmPackage}) or remote HTTP ${BRAND.mcpEndpointPath}.`,
    pathWithoutLocale: '/mcp/',
    locale,
  });

  const remoteEndpoint = `${BRAND.siteUrl}${BRAND.mcpEndpointPath}`;

  const clientConfigs = useMemo<Record<ClientConfigId, { title: string; filename: string; note: string; code: string }>>(
    () => ({
      claude: {
        title: 'claude_desktop_config.json (Local stdio)',
        filename: 'claude_desktop_config.json',
        note: 'Runs locally via npx with zero data leaving your workstation.',
        code: JSON.stringify(
          {
            mcpServers: {
              jellytools: {
                command: 'npx',
                args: ['-y', BRAND.mcpNpmPackage],
              },
            },
          },
          null,
          2
        ),
      },
      cursor: {
        title: '.cursor/mcp.json (Project or Global)',
        filename: 'mcp.json',
        note: 'Drop into .cursor/mcp.json in any repository or ~/.cursor/mcp.json globally.',
        code: JSON.stringify(
          {
            mcpServers: {
              jellytools: {
                command: 'npx',
                args: ['-y', BRAND.mcpNpmPackage],
              },
              'jellytools-remote': {
                url: remoteEndpoint,
              },
            },
          },
          null,
          2
        ),
      },
      chatgpt: {
        title: 'ChatGPT Custom MCP Connector (Remote Streamable HTTP)',
        filename: 'chatgpt-mcp-connector.json',
        note: `In ChatGPT Settings → Connectors → Developer Mode, point the MCP Server URL to ${remoteEndpoint}.`,
        code: JSON.stringify(
          {
            name: BRAND.name,
            description: `${BRAND.name} 24 deterministic developer, data, security, and text utilities`,
            mcp_url: remoteEndpoint,
            transport: 'streamable-http',
            authentication: 'none',
            discovery_manifest: `${BRAND.siteUrl}/.well-known/mcp.json`,
          },
          null,
          2
        ),
      },
      manus: {
        title: 'Manus / Composio MCP Integration Config',
        filename: 'manus-mcp-config.json',
        note: 'Supports both hosted Streamable HTTP and self-hosted Docker/stdio environments.',
        code: JSON.stringify(
          {
            mcpServers: {
              jellytools: {
                transport: 'http',
                url: remoteEndpoint,
                fallbackStdio: {
                  command: 'npx',
                  args: ['-y', BRAND.mcpNpmPackage],
                },
              },
            },
          },
          null,
          2
        ),
      },
    }),
    [remoteEndpoint]
  );

  const dockerSnippet = `docker run -d --name jellytools-mcp -p 3000:3000 \\
  -e PORT=3000 \\
  node:22-alpine sh -c "npx -y ${BRAND.mcpNpmPackage} --http --port 3000"`;

  const sluggableByMcp = useMemo(() => {
    const map = new Map<string, { slug: string; title: string }[]>();
    for (const tool of TOOLS) {
      if (!tool.mcpTool) continue;
      const list = map.get(tool.mcpTool) ?? [];
      list.push({ slug: tool.slug, title: tool.title });
      map.set(tool.mcpTool, list);
    }
    return map;
  }, []);

  const filteredTools = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return MCP_TOOL_CATALOG;
    return MCP_TOOL_CATALOG.filter((entry) => {
      const linked = sluggableByMcp.get(entry.name) ?? [];
      return (
        entry.name.toLowerCase().includes(q) ||
        entry.category.toLowerCase().includes(q) ||
        entry.description.toLowerCase().includes(q) ||
        entry.params.toLowerCase().includes(q) ||
        linked.some((t) => t.slug.includes(q) || t.title.toLowerCase().includes(q))
      );
    });
  }, [query, sluggableByMcp]);

  const activeCfg = clientConfigs[activeClient];

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-6 sm:px-6 sm:py-8">
      {/* Hero */}
      <section className="brutal-card bg-[var(--accent-soft)] p-6">
        <div className="inline-flex items-center gap-2 rounded-full border border-[color-mix(in_srgb,var(--accent)_30%,transparent)] bg-[var(--surface)] px-3 py-1 font-mono text-[11px] font-bold uppercase text-[var(--accent)]">
          <Bot className="h-3.5 w-3.5" />
          <span>MODEL CONTEXT PROTOCOL (MCP) · 24 AGENT TOOLS</span>
        </div>
        <h1 className="display-heading mt-2 text-3xl sm:text-4xl">
          {BRAND.name} MCP Server
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[var(--ink-2)]">
          Connect Claude Desktop, Cursor, ChatGPT, or Manus to {BRAND.name}’s deterministic transformation,
          validation, crypto, network, and calculation tools. Run locally over stdio via{' '}
          <code className="font-mono font-bold">npx {BRAND.mcpNpmPackage}</code> or connect over Streamable HTTP at{' '}
          <code className="font-mono font-bold">{remoteEndpoint}</code>.
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <CopyButton
            text={`npx -y ${BRAND.mcpNpmPackage}`}
            label={`Copy npx ${BRAND.mcpNpmPackage}`}
            variant="primary"
          />
          <CopyButton text={remoteEndpoint} label={`Copy ${BRAND.mcpEndpointPath} URL`} />
          <a
            href="/.well-known/mcp.json"
            target="_blank"
            rel="noreferrer"
            className="brutal-btn px-3 py-1.5 text-xs"
          >
            <FileCode2 className="h-3.5 w-3.5" />
            <span>/.well-known/mcp.json</span>
          </a>
          <a href="/llms.txt" target="_blank" rel="noreferrer" className="brutal-btn px-3 py-1.5 text-xs">
            <ExternalLink className="h-3.5 w-3.5" />
            <span>/llms.txt</span>
          </a>
          <a href="/llms-full.txt" target="_blank" rel="noreferrer" className="brutal-btn px-3 py-1.5 text-xs">
            <ExternalLink className="h-3.5 w-3.5" />
            <span>/llms-full.txt</span>
          </a>
          <a href={BRAND.githubUrl} target="_blank" rel="noreferrer" className="brutal-btn px-3 py-1.5 text-xs">
            <ExternalLink className="h-3.5 w-3.5" />
            <span>SKILL.md / GitHub</span>
          </a>
        </div>
      </section>

      {/* Transport Overview Cards */}
      <section className="grid gap-4 md:grid-cols-3">
        <div className="brutal-card p-5 space-y-2">
          <div className="flex items-center gap-2 text-sm font-black uppercase">
            <Terminal className="h-4 w-4" />
            <span>1. Local stdio (Zero Upload)</span>
          </div>
          <p className="text-xs leading-relaxed text-[var(--ink-2)]">
            Best for Claude Desktop, Cursor, and local CLI agents. Spawns inside your workstation so payloads never leave localhost.
          </p>
          <pre className="overflow-x-auto rounded border border-[var(--line-mid)] bg-[var(--field)] p-2.5 font-mono text-xs">
            npx -y {BRAND.mcpNpmPackage}
          </pre>
        </div>

        <div className="brutal-card p-5 space-y-2">
          <div className="flex items-center gap-2 text-sm font-black uppercase">
            <Globe className="h-4 w-4" />
            <span>2. Remote HTTP {BRAND.mcpEndpointPath}</span>
          </div>
          <p className="text-xs leading-relaxed text-[var(--ink-2)]">
            Stateless Streamable HTTP MCP endpoint for web agents like ChatGPT Connectors, Manus, and Composio.
          </p>
          <pre className="overflow-x-auto rounded border border-[var(--line-mid)] bg-[var(--field)] p-2.5 font-mono text-xs">
            {remoteEndpoint}
          </pre>
        </div>

        <div className="brutal-card p-5 space-y-2">
          <div className="flex items-center gap-2 text-sm font-black uppercase">
            <ShieldCheck className="h-4 w-4" />
            <span>3. Machine Discovery</span>
          </div>
          <p className="text-xs leading-relaxed text-[var(--ink-2)]">
            Crawlers and agent orchestrators auto-discover capabilities via standard manifests without scraping JS bundles.
          </p>
          <div className="flex flex-wrap gap-1.5 pt-1 font-mono text-[11px]">
            <a href="/.well-known/mcp.json" className="rounded-full border border-[var(--line-mid)] bg-[var(--field)] px-2.5 py-0.5 hover:border-[var(--accent)] hover:text-[var(--accent)]">
              .well-known/mcp.json
            </a>
            <a href="/llms.txt" className="rounded-full border border-[var(--line-mid)] bg-[var(--field)] px-2.5 py-0.5 hover:border-[var(--accent)] hover:text-[var(--accent)]">
              llms.txt
            </a>
            <a href="/llms-full.txt" className="rounded-full border border-[var(--line-mid)] bg-[var(--field)] px-2.5 py-0.5 hover:border-[var(--accent)] hover:text-[var(--accent)]">
              llms-full.txt
            </a>
          </div>
        </div>
      </section>

      {/* Interactive Client Config Tabs */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="display-heading text-xl">Client Setup Configs</h2>
            <p className="text-xs text-[var(--ink-2)]">{activeCfg.note}</p>
          </div>
          <BrutalTabs
            active={activeClient}
            onChange={(id) => setActiveClient(id as ClientConfigId)}
            tabs={[
              { id: 'claude', label: 'Claude Desktop' },
              { id: 'cursor', label: 'Cursor' },
              { id: 'chatgpt', label: 'ChatGPT / Remote MCP' },
              { id: 'manus', label: 'Manus / Composio' },
            ]}
          />
        </div>
        <CodeOutput
          title={activeCfg.title}
          filename={activeCfg.filename}
          code={activeCfg.code}
        />
      </section>

      {/* Self-Hosting Docker Guide */}
      <section className="brutal-card p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Container className="h-4 w-4" />
          <h2 className="display-heading text-lg">Self-Hosting via Docker</h2>
        </div>
        <p className="text-xs leading-relaxed text-[var(--ink-2)]">
          Keep remote HTTP tool execution inside your own VPC or homelab. Expose port 3000 behind TLS and point any MCP client to{' '}
          <code className="font-mono font-bold">https://your-host{BRAND.mcpEndpointPath}</code>.
        </p>
        <CodeOutput
          title="Docker HTTP Server Command"
          filename="start-jellytools-mcp.sh"
          code={dockerSnippet}
        />
      </section>

      {/* Searchable Table of All 24 MCP Tools */}
      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Server className="h-5 w-5" />
            <h2 className="display-heading text-xl">
              All {MCP_TOOL_CATALOG.length} MCP Tools
            </h2>
          </div>
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-3)]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter MCP tools, params, slugs…"
              className="brutal-input w-full pl-9"
            />
          </div>
        </div>

        <div className="brutal-card overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--line-mid)] bg-[var(--surface-2)] font-mono text-[11px] uppercase text-[var(--ink-2)]">
                <th className="px-3.5 py-2.5">MCP Tool</th>
                <th className="px-3.5 py-2.5">Category</th>
                <th className="px-3.5 py-2.5">Capability & Parameters</th>
                <th className="px-3.5 py-2.5">Browser Tools</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line-soft)]">
              {filteredTools.map((entry) => {
                const matched = sluggableByMcp.get(entry.name) ?? [];
                return (
                  <tr key={entry.name} className="align-top hover:bg-[var(--field)]">
                    <td className="px-3.5 py-3 font-mono font-bold whitespace-nowrap">
                      <span className="rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-emerald-700 [[data-theme=dark]_&]:text-emerald-300">
                        {entry.name}
                      </span>
                    </td>
                    <td className="px-3.5 py-3 font-semibold text-[var(--ink-2)] whitespace-nowrap">
                      {entry.category}
                    </td>
                    <td className="px-3.5 py-3 space-y-1">
                      <div className="leading-relaxed text-[var(--ink)]">{entry.description}</div>
                      <div className="font-mono text-[11px] text-[var(--ink-3)]">
                        params: {entry.params}
                      </div>
                    </td>
                    <td className="px-3.5 py-3">
                      <div className="flex flex-wrap gap-1">
                        <Link
                          to={localePath(locale, `/tools/${entry.exampleSlug}/`)}
                          className="rounded-full border border-[var(--line-mid)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[11px] font-semibold hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                        >
                          {entry.exampleSlug}
                        </Link>
                        {matched.length > 1 && (
                          <span className="px-1 py-0.5 font-mono text-[10px] text-[var(--ink-3)]">
                            +{matched.length - 1} more
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredTools.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-sm text-[var(--ink-3)]">
                    No MCP tools match “{query}”.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
