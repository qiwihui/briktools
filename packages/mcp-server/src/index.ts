#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { SERVER_NAME, SERVER_VERSION } from './config.js';
import { resolvePort, startHttpServer } from './http.js';
import { createMcpServer } from './server.js';
import { registerLocalFileTools } from './tools/localFiles.js';

function printUsage(): void {
  console.log(`Usage: briktools-mcp [options]

Options:
  --http            Start the Streamable HTTP server instead of stdio
  --port <N>        Port for HTTP mode (default: PORT env or 3333; 0 for ephemeral)
  -v, --version     Print server name and version
  -h, --help        Show this help message`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);

  if (args.includes('--help') || args.includes('-h')) {
    printUsage();
    process.exit(0);
  }

  if (args.includes('--version') || args.includes('-v')) {
    console.log(`${SERVER_NAME} ${SERVER_VERSION}`);
    process.exit(0);
  }

  if (args.includes('--http')) {
    const port = resolvePort(args);
    await startHttpServer(port);
    return;
  }

  const server = createMcpServer();
  registerLocalFileTools(server);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('Fatal MCP server error:', err);
  process.exit(1);
});
