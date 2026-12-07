import type { ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';

export const BRAND_NAME = process.env.BRAND_NAME?.trim() || 'BrikTools';
export const SITE_URL = (process.env.SITE_URL?.trim() || 'https://briktools.com').replace(/\/+$/, '');
export const SERVER_NAME = process.env.MCP_SERVER_NAME?.trim() || '@qiwihui/briktools-mcp';
export const SERVER_VERSION = '1.1.0';

export type McpToolAnnotationSpec = ToolAnnotations & {
  title: string;
  readOnlyHint: boolean;
  destructiveHint: boolean;
  idempotentHint: boolean;
  openWorldHint: false;
};

function makeAnnotations(
  title: string,
  idempotentHint = true,
  readOnlyHint = true,
  destructiveHint = false
): McpToolAnnotationSpec {
  return {
    title,
    readOnlyHint,
    destructiveHint,
    idempotentHint,
    openWorldHint: false,
  };
}

export const TOOL_ANNOTATIONS: Record<string, ToolAnnotations> = {
  catalog_search: makeAnnotations('Search Tool Catalog', true),
  json_transform: makeAnnotations('JSON & YAML Transform', true),
  csv_transform: makeAnnotations('CSV & TSV Transform', true),
  text_clean_extract: makeAnnotations('Text Clean & Extract', true),
  case_convert: makeAnnotations('Case Converter', true),
  encoding_convert: makeAnnotations('Encoding Converter', true),
  regex_test: makeAnnotations('Regular Expression Tester', true),
  hash_compute: makeAnnotations('Hash & HMAC Generator', true),
  crypto_aes_gcm: makeAnnotations('AES-256-GCM Encrypt & Decrypt', false),
  password_generate: makeAnnotations('Cryptographic Password & Secret Generator', false),
  jwt_inspect_sign: makeAnnotations('JWT Decode, Sign & Verify', true),
  totp_generate: makeAnnotations('RFC 6238 TOTP Code Generator', false),
  uuid_nanoid_generate: makeAnnotations('Bulk UUID v4 / v7 & NanoID Generator', false),
  unit_convert: makeAnnotations('Unit Converter (11 Categories)', true),
  finance_calculate: makeAnnotations('Finance & Business Calculator', true),
  subnet_calculate: makeAnnotations('IPv4 Subnet Calculator', true),
  chmod_calculate: makeAnnotations('Unix Chmod Calculator', true),
  cron_explain: makeAnnotations('Cron Expression Explainer', true),
  semver_compare: makeAnnotations('SemVer Parser, Comparator & Bumper', true),
  color_convert_contrast: makeAnnotations('Color Converter & WCAG Contrast Checker', true),
  qr_generate: makeAnnotations('QR Code Generator', true),
  markdown_convert: makeAnnotations('Markdown Converter', true),
  text_diff: makeAnnotations('Text Diff', true),
  sql_format: makeAnnotations('SQL Formatter & Minifier', true),
  image_strip_exif: makeAnnotations('Strip Image EXIF & Metadata', true, false, true),
  image_batch_inspect: makeAnnotations('Batch Inspect Local Images', true, true, false),
  pdf_merge_local: makeAnnotations('Merge Local PDFs', true, false, false),
  pdf_extract_pages_local: makeAnnotations('Inspect & Extract Local PDF Pages', true, false, false),
  csv_clean_file: makeAnnotations('Clean Local CSV/TSV File', true, false, false),
  asset_generate_og: makeAnnotations('Generate Open Graph SVG Card', true, false, false),
};

export function getToolAnnotations(name: string): ToolAnnotations {
  const spec = TOOL_ANNOTATIONS[name];
  if (!spec) {
    return makeAnnotations(name, true);
  }
  return { ...spec };
}

export type McpToolResult = {
  [key: string]: unknown;
  content: Array<{ type: 'text'; text: string }>;
  isError?: boolean;
};

export function ok(data: unknown): McpToolResult {
  const text = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
  return {
    content: [{ type: 'text', text }],
  };
}

export function fail(message: string, details?: unknown): McpToolResult {
  const payload = details === undefined ? { error: message } : { error: message, details };
  return {
    isError: true,
    content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
  };
}
