import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerGetFileNameTool } from './tools/get-file-name.ts';

export const SERVER_NAME = 'figma-mcp';
export const SERVER_VERSION = '0.1.0';

export function createServer(): McpServer {
  const server = new McpServer({
    name: SERVER_NAME,
    version: SERVER_VERSION,
  });

  registerGetFileNameTool(server);

  return server;
}
