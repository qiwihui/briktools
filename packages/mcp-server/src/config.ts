export const BRAND_NAME = process.env.BRAND_NAME?.trim() || 'Jelly Tools';
export const SITE_URL = (process.env.SITE_URL?.trim() || 'https://jellytools.qiwihui.com').replace(/\/+$/, '');
export const SERVER_NAME = process.env.MCP_SERVER_NAME?.trim() || '@qiwihui/jellytools-mcp';
export const SERVER_VERSION = '1.0.0';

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
