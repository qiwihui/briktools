import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { SERVER_NAME, SERVER_VERSION } from './config.js';
import { registerCatalogTools } from './tools/catalog.js';
import { registerDataTools } from './tools/data.js';
import { registerDesignTools } from './tools/design.js';
import { registerDeveloperTools } from './tools/developer.js';
import { registerSecurityTools } from './tools/security.js';
import { registerTextTools } from './tools/text.js';
import { registerUtilityTools } from './tools/utilities.js';

export const TOOL_NAMES = [
  'catalog_search',
  'json_transform',
  'csv_transform',
  'text_clean_extract',
  'case_convert',
  'encoding_convert',
  'regex_test',
  'hash_compute',
  'crypto_aes_gcm',
  'password_generate',
  'jwt_inspect_sign',
  'totp_generate',
  'uuid_nanoid_generate',
  'unit_convert',
  'finance_calculate',
  'subnet_calculate',
  'chmod_calculate',
  'cron_explain',
  'semver_compare',
  'color_convert_contrast',
  'qr_generate',
  'markdown_convert',
  'text_diff',
  'sql_format',
] as const;

export function createMcpServer(): McpServer {
  const server = new McpServer({
    name: SERVER_NAME,
    version: SERVER_VERSION,
  });

  registerCatalogTools(server);
  registerDataTools(server);
  registerTextTools(server);
  registerDeveloperTools(server);
  registerSecurityTools(server);
  registerUtilityTools(server);
  registerDesignTools(server);

  return server;
}
