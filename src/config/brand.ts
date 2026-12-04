const env = (
  import.meta as { env?: { VITE_SITE_URL?: string; VITE_MCP_HTTP_URL?: string } }
)?.env;
const envSiteUrl = env?.VITE_SITE_URL;
const envMcpHttpUrl = env?.VITE_MCP_HTTP_URL;

export const BRAND = {
  name: 'Jelly Tools',
  shortName: 'JELLY TOOLS',
  siteUrl: (envSiteUrl || 'https://jellytools.qiwihui.com').replace(/\/+$/, ''),
  tagline: '546 Free Online Tools, No Upload',
  description:
    'Everything you need, right in your browser. 546 free client-side tools across 12 categories. Your files never leave this device.',
  authorName: 'Qiwihui',
  authorHandle: '@qiwihuix',
  email: 'hi@qiwihui.com',
  githubUrl: 'https://github.com/qiwihui/jellytools',
  xUrl: 'https://x.com/qiwihuix',
  buyMeACoffeeUrl: 'https://buymeacoffee.com/qiwihui',
  mcpNpmPackage: '@qiwihui/jellytools-mcp',
  mcpEndpointPath: '/mcp',
  mcpHttpUrl: (envMcpHttpUrl || '').trim().replace(/\/mcp\/?$/, '').replace(/\/+$/, ''),
  ogImageDefault: '/og/default.png',
  storagePrefix: 'jellytools',
  dbName: 'jellytools-local-v1',
  exportPrefix: 'jellytools-',
  showSupportButton: true,
  showCareerPage: false,
} as const;

export type BrandConfig = typeof BRAND;
