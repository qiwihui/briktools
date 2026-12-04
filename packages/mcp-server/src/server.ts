import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { BRAND_NAME, SERVER_NAME, SERVER_VERSION, SITE_URL } from './config.js';
import { loadCatalog, registerCatalogTools, SLUG_TO_MCP_TOOL } from './tools/catalog.js';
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

export const RESOURCE_URIS = [
  'jellytools://catalog',
  'jellytools://categories',
  'jellytools://tool/{slug}',
] as const;

export const PROMPT_NAMES = [
  'find_tool',
  'transform_data',
  'security_toolkit',
  'format_and_diff',
] as const;

const CATALOG_CATEGORIES = [
  'images',
  'pdf',
  'data',
  'developer',
  'text',
  'design',
  'files',
  'utilities',
  'business',
  'social',
  'security',
  'media',
] as const;

function registerResources(server: McpServer): void {
  server.registerResource(
    'jellytools-catalog',
    'jellytools://catalog',
    {
      title: `${BRAND_NAME} Full Tool Catalog`,
      description: `Complete JSON snapshot of all ${BRAND_NAME} utilities with web URLs and matching local MCP tool names.`,
      mimeType: 'application/json',
    },
    async (uri) => {
      const catalog = loadCatalog();
      const tools = catalog.map((entry) => {
        const mcpTool = SLUG_TO_MCP_TOOL[entry.slug];
        return {
          ...entry,
          url: `${SITE_URL}/tools/${entry.slug}/`,
          ...(mcpTool ? { mcpTool } : {}),
        };
      });
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(
              {
                brand: BRAND_NAME,
                siteUrl: SITE_URL,
                totalTools: tools.length,
                tools,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  server.registerResource(
    'jellytools-categories',
    'jellytools://categories',
    {
      title: `${BRAND_NAME} Categories`,
      description: `All 12 ${BRAND_NAME} utility categories with tool counts and category links.`,
      mimeType: 'application/json',
    },
    async (uri) => {
      const catalog = loadCatalog();
      const categories = CATALOG_CATEGORIES.map((category) => {
        const primaryCount = catalog.filter((t) => t.primaryCategory === category).length;
        const toolCount = catalog.filter(
          (t) => t.primaryCategory === category || t.categories.includes(category)
        ).length;
        return {
          category,
          toolCount,
          primaryCount,
          url: `${SITE_URL}/${category}/`,
        };
      });
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(
              {
                brand: BRAND_NAME,
                siteUrl: SITE_URL,
                totalCategories: categories.length,
                totalTools: catalog.length,
                categories,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  server.registerResource(
    'jellytools-tool-detail',
    new ResourceTemplate('jellytools://tool/{slug}', { list: undefined }),
    {
      title: `${BRAND_NAME} Tool Detail`,
      description: `Look up a single ${BRAND_NAME} utility by slug, returning metadata, web URL, and local MCP tool mapping.`,
      mimeType: 'application/json',
    },
    async (uri, variables) => {
      const rawSlug = Array.isArray(variables.slug) ? variables.slug[0] : variables.slug;
      const slug = decodeURIComponent(String(rawSlug ?? '')).trim();
      const catalog = loadCatalog();
      const entry = catalog.find((t) => t.slug === slug);

      if (!entry) {
        return {
          contents: [
            {
              uri: uri.href,
              mimeType: 'application/json',
              text: JSON.stringify(
                {
                  found: false,
                  notFound: true,
                  slug,
                  error: `Tool "${slug}" not found in ${BRAND_NAME} catalog.`,
                  catalogUrl: `${SITE_URL}/tools/`,
                },
                null,
                2
              ),
            },
          ],
        };
      }

      const mcpTool = SLUG_TO_MCP_TOOL[entry.slug];
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(
              {
                found: true,
                ...entry,
                url: `${SITE_URL}/tools/${entry.slug}/`,
                ...(mcpTool ? { mcpTool } : {}),
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );
}

function registerPrompts(server: McpServer): void {
  server.registerPrompt(
    'find_tool',
    {
      title: 'Find Jelly Tools Utility',
      description: 'Discover the right local MCP tool or web utility for a given task.',
      argsSchema: {
        task: z.string().describe('Task to accomplish (e.g. "merge pdf", "subnet mask", "jwt decode").'),
        category: z.string().optional().describe('Optional category filter (e.g. "pdf", "data", "security").'),
      },
    },
    ({ task, category }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: [
              `Find the best ${BRAND_NAME} utility for: "${task}"${category ? ` in category "${category}"` : ''}.`,
              `Use \`catalog_search\` with query="${task}"${category ? ` and category="${category}"` : ''}.`,
              `If a matching \`mcpTool\` is present, run it directly; otherwise inspect \`jellytools://tool/{slug}\` and provide the ${SITE_URL} link.`,
            ].join('\n'),
          },
        },
      ],
    })
  );

  server.registerPrompt(
    'transform_data',
    {
      title: 'Transform JSON, YAML, CSV, or TSV Data',
      description: 'Convert, validate, flatten, query, deduplicate, or generate TypeScript/SQL from structured data.',
      argsSchema: {
        input: z.string().describe('JSON, YAML, CSV, or TSV payload to transform.'),
        goal: z.string().optional().describe('Target format or operation (e.g. "to_yaml", "to_typescript", "to_sql", "jsonpath").'),
      },
    },
    ({ input, goal }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: [
              `Transform the following structured data locally using \`json_transform\` or \`csv_transform\`.`,
              ...(goal ? [`Goal: ${goal}`] : []),
              '',
              input,
            ].join('\n'),
          },
        },
      ],
    })
  );

  server.registerPrompt(
    'security_toolkit',
    {
      title: 'Run Local Security & Crypto Tools',
      description: 'Perform hashing, AES-256-GCM encryption, password generation, JWT checks, TOTP codes, or UUID/NanoID creation.',
      argsSchema: {
        operation: z.string().describe('Operation (hash, encrypt, decrypt, password, jwt, totp, uuid).'),
        details: z.string().optional().describe('Optional parameters, algorithm, or input payload.'),
      },
    },
    ({ operation, details }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: [
              `Execute the local ${BRAND_NAME} security workflow for "${operation}".`,
              `Available tools: \`hash_compute\`, \`crypto_aes_gcm\`, \`password_generate\`, \`jwt_inspect_sign\`, \`totp_generate\`, \`uuid_nanoid_generate\`.`,
              ...(details ? [`Details: ${details}`] : []),
            ].join('\n'),
          },
        },
      ],
    })
  );

  server.registerPrompt(
    'format_and_diff',
    {
      title: 'Format Text, Markdown, or SQL & Diff Inputs',
      description: 'Clean lines, convert identifier casing, render Markdown, format SQL, or diff two texts.',
      argsSchema: {
        content: z.string().describe('Primary text, Markdown, or SQL input.'),
        compareWith: z.string().optional().describe('Optional second text to compare with via text_diff.'),
      },
    },
    ({ content, compareWith }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: [
              compareWith
                ? `Compare the two inputs below using \`text_diff\` and summarize the differences.`
                : `Format or clean the content below using \`sql_format\`, \`markdown_convert\`, \`text_clean_extract\`, or \`case_convert\`.`,
              '',
              '--- Primary ---',
              content,
              ...(compareWith ? ['', '--- Compare With ---', compareWith] : []),
            ].join('\n'),
          },
        },
      ],
    })
  );
}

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
  registerResources(server);
  registerPrompts(server);

  return server;
}
