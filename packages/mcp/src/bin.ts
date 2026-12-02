#!/usr/bin/env node
import { DEFAULT_HOST, DEFAULT_HTTP_PORT } from '@antigravity-bridge/protocol';
import { AntigravityBridgeClient } from '@antigravity-bridge/sdk';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createMcpBridgeServer } from './server.js';

async function main(): Promise<void> {
  const baseUrl = process.env.AGB_URL?.trim() || `http://${DEFAULT_HOST}:${DEFAULT_HTTP_PORT}`;
  const sessionId = process.env.AGB_SESSION?.trim() || undefined;
  const authToken = process.env.AGB_TOKEN?.trim() || undefined;

  const client = new AntigravityBridgeClient({
    baseUrl,
    sessionId,
    authToken,
  });

  const server = createMcpBridgeServer(client);
  const transport = new StdioServerTransport();

  const shutdown = () => {
    void server.close().finally(() => process.exit(0));
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);

  await server.connect(transport);
}

main().catch((err) => {
  console.error('agb-mcp fatal error:', err);
  process.exit(1);
});
