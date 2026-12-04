import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { BRAND_NAME, SERVER_NAME, SERVER_VERSION, SITE_URL } from './config.js';
import { createMcpServer, PROMPT_NAMES, RESOURCE_URIS, TOOL_NAMES } from './server.js';
import { loadCatalog } from './tools/catalog.js';

export interface WorkerEnv {
  SITE_URL?: string;
  BRAND_NAME?: string;
  MCP_SERVER_NAME?: string;
  OPENAI_APPS_CHALLENGE?: string;
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, mcp-session-id, Last-Event-ID',
  'Access-Control-Expose-Headers': 'mcp-session-id',
};

function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(CORS_HEADERS)) {
    headers.set(k, v);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
    },
  });
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const brandName = env.BRAND_NAME?.trim() || BRAND_NAME;
    const siteUrl = (env.SITE_URL?.trim() || SITE_URL).replace(/\/+$/, '');
    const serverName = env.MCP_SERVER_NAME?.trim() || SERVER_NAME;
    const catalogCount = loadCatalog().length;

    if (request.method === 'GET' && url.pathname === '/') {
      return jsonResponse({
        name: serverName,
        brand: brandName,
        version: SERVER_VERSION,
        runtime: 'cloudflare-workers',
        homepage: siteUrl,
        endpoints: ['/mcp', '/health', '/.well-known/mcp.json'],
      });
    }

    if (request.method === 'GET' && url.pathname === '/health') {
      return jsonResponse({
        status: 'ok',
        runtime: 'cloudflare-workers',
        brand: brandName,
        server: serverName,
        version: SERVER_VERSION,
        siteUrl,
        tools: TOOL_NAMES.length,
        catalogTools: catalogCount,
        transport: 'streamable-http',
      });
    }

    if (request.method === 'GET' && url.pathname === '/.well-known/openai-apps-challenge') {
      const challengeToken = env.OPENAI_APPS_CHALLENGE?.trim();
      if (!challengeToken) {
        return new Response('Not configured', {
          status: 404,
          headers: {
            'Content-Type': 'text/plain; charset=utf-8',
            'Cache-Control': 'no-store',
            ...CORS_HEADERS,
          },
        });
      }
      return new Response(challengeToken, {
        status: 200,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store',
          ...CORS_HEADERS,
        },
      });
    }

    if (request.method === 'GET' && url.pathname === '/.well-known/mcp.json') {
      return jsonResponse({
        name: serverName,
        brand: brandName,
        version: SERVER_VERSION,
        description: `${brandName} local developer, security, data, text, design, and utility MCP server.`,
        homepage: siteUrl,
        endpoint: '/mcp',
        serverJsonUrl: '/.well-known/mcp.json',
        transports: ['streamable-http', 'stdio'],
        capabilities: {
          tools: true,
          resources: true,
          prompts: true,
        },
        toolCount: TOOL_NAMES.length,
        catalogToolCount: catalogCount,
        tools: TOOL_NAMES,
        resources: RESOURCE_URIS,
        prompts: PROMPT_NAMES,
      });
    }

    if (url.pathname === '/mcp') {
      if (request.method !== 'POST') {
        return jsonResponse(
          {
            jsonrpc: '2.0',
            error: {
              code: -32000,
              message: 'Stateless Streamable HTTP endpoint accepts POST /mcp.',
            },
            id: null,
          },
          405
        );
      }

      const mcpServer = createMcpServer();
      const transport = new WebStandardStreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
      });

      try {
        await mcpServer.connect(transport);
        const mcpRes = await transport.handleRequest(request);
        const body = await mcpRes.arrayBuffer();
        const headers = new Headers(mcpRes.headers);
        for (const [k, v] of Object.entries(CORS_HEADERS)) {
          headers.set(k, v);
        }
        return withCors(
          new Response(body, {
            status: mcpRes.status,
            statusText: mcpRes.statusText,
            headers,
          })
        );
      } catch (err) {
        return jsonResponse(
          {
            jsonrpc: '2.0',
            error: {
              code: -32603,
              message: err instanceof Error ? err.message : 'Internal server error',
            },
            id: null,
          },
          500
        );
      } finally {
        await transport.close().catch(() => {});
        await mcpServer.close().catch(() => {});
      }
    }

    return jsonResponse(
      {
        error: 'Not found',
        endpoints: ['/mcp', '/health', '/.well-known/mcp.json'],
      },
      404
    );
  },
};
