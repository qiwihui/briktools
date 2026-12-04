#!/usr/bin/env node
import crypto from 'node:crypto';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import { BRAND_NAME, SERVER_NAME, SERVER_VERSION, SITE_URL } from './config.js';
import { createMcpServer, TOOL_NAMES } from './server.js';
import { loadCatalog } from './tools/catalog.js';

function resolvePort(argv: string[]): number {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--port' && argv[i + 1]) {
      const p = Number(argv[i + 1]);
      if (Number.isInteger(p) && p > 0 && p <= 65535) return p;
    } else if (arg.startsWith('--port=')) {
      const p = Number(arg.slice('--port='.length));
      if (Number.isInteger(p) && p > 0 && p <= 65535) return p;
    }
  }
  const envPort = Number(process.env.PORT);
  if (Number.isInteger(envPort) && envPort > 0 && envPort <= 65535) return envPort;
  return 3333;
}

function setCorsHeaders(res: ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept, mcp-session-id, Last-Event-ID');
  res.setHeader('Access-Control-Expose-Headers', 'mcp-session-id');
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body, null, 2));
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  const maxBytes = 10 * 1024 * 1024;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > maxBytes) {
      throw new Error('Request body exceeds 10MB limit.');
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return undefined;
  return JSON.parse(raw);
}

interface ActiveSession {
  server: McpServer;
  transport: StreamableHTTPServerTransport;
}

const sessions = new Map<string, ActiveSession>();

async function handleMcpRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const sessionIdHeader = req.headers['mcp-session-id'];
  const sessionId = Array.isArray(sessionIdHeader) ? sessionIdHeader[0] : sessionIdHeader;

  if (req.method === 'POST') {
    let parsedBody: unknown;
    try {
      parsedBody = await readJsonBody(req);
    } catch (err) {
      sendJson(res, 400, {
        jsonrpc: '2.0',
        error: { code: -32700, message: err instanceof Error ? err.message : 'Invalid JSON body' },
        id: null,
      });
      return;
    }

    if (sessionId) {
      const existing = sessions.get(sessionId);
      if (!existing) {
        sendJson(res, 404, {
          jsonrpc: '2.0',
          error: { code: -32001, message: `Unknown MCP session "${sessionId}".` },
          id: null,
        });
        return;
      }
      await existing.transport.handleRequest(req, res, parsedBody);
      return;
    }

    if (isInitializeRequest(parsedBody)) {
      const mcpServer = createMcpServer();
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => crypto.randomUUID(),
        onsessioninitialized: (sid) => {
          sessions.set(sid, { server: mcpServer, transport });
        },
      });
      transport.onclose = () => {
        if (transport.sessionId) {
          sessions.delete(transport.sessionId);
        }
        void mcpServer.close();
      };
      await mcpServer.connect(transport);
      await transport.handleRequest(req, res, parsedBody);
      return;
    }

    // Stateless fallback for direct JSON-RPC calls without prior initialize session
    const statelessServer = createMcpServer();
    const statelessTransport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });
    res.on('close', () => {
      void statelessTransport.close();
      void statelessServer.close();
    });
    await statelessServer.connect(statelessTransport);
    await statelessTransport.handleRequest(req, res, parsedBody);
    return;
  }

  if (req.method === 'GET' || req.method === 'DELETE') {
    if (!sessionId || !sessions.has(sessionId)) {
      sendJson(res, sessionId ? 404 : 400, {
        jsonrpc: '2.0',
        error: {
          code: -32000,
          message: sessionId ? `Unknown MCP session "${sessionId}".` : 'Missing mcp-session-id header.',
        },
        id: null,
      });
      return;
    }
    const existing = sessions.get(sessionId)!;
    await existing.transport.handleRequest(req, res);
    return;
  }

  sendJson(res, 405, { error: 'Method not allowed' });
}

const port = resolvePort(process.argv.slice(2));
const catalogCount = loadCatalog().length;

const httpServer = http.createServer(async (req, res) => {
  setCorsHeaders(res);

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  if (req.method === 'GET' && reqUrl.pathname === '/health') {
    sendJson(res, 200, {
      status: 'ok',
      brand: BRAND_NAME,
      server: SERVER_NAME,
      version: SERVER_VERSION,
      siteUrl: SITE_URL,
      tools: TOOL_NAMES.length,
      catalogTools: catalogCount,
      activeSessions: sessions.size,
      transport: 'streamable-http',
    });
    return;
  }

  if (req.method === 'GET' && reqUrl.pathname === '/.well-known/mcp.json') {
    sendJson(res, 200, {
      name: SERVER_NAME,
      brand: BRAND_NAME,
      version: SERVER_VERSION,
      description: `${BRAND_NAME} local developer, security, data, text, design, and utility MCP server.`,
      homepage: SITE_URL,
      endpoint: '/mcp',
      transports: ['streamable-http', 'stdio'],
      capabilities: {
        tools: true,
        resources: false,
        prompts: false,
      },
      toolCount: TOOL_NAMES.length,
      catalogToolCount: catalogCount,
      tools: TOOL_NAMES,
    });
    return;
  }

  if (reqUrl.pathname === '/mcp') {
    try {
      await handleMcpRequest(req, res);
    } catch (err) {
      if (!res.headersSent) {
        sendJson(res, 500, {
          jsonrpc: '2.0',
          error: { code: -32603, message: err instanceof Error ? err.message : 'Internal server error' },
          id: null,
        });
      }
    }
    return;
  }

  sendJson(res, 404, { error: 'Not found', endpoints: ['/mcp', '/health', '/.well-known/mcp.json'] });
});

httpServer.listen(port, '0.0.0.0', () => {
  console.log(`${BRAND_NAME} MCP HTTP server listening on http://0.0.0.0:${port}/mcp`);
});
