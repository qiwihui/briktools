const envSiteUrl =
  (import.meta as { env?: { VITE_SITE_URL?: string } })?.env?.VITE_SITE_URL;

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
  storagePrefix: 'jellytools',
  dbName: 'jellytools-local-v1',
  exportPrefix: 'jellytools-',
  showSupportButton: true,
  showCareerPage: false,
} as const;

export type BrandConfig = typeof BRAND;
