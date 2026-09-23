import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { AssetStore } from '../assets/asset-store.ts';
import { SERVER_NAME, SERVER_VERSION } from '../config.ts';
import type { FigmaNodes } from '../figma/figma-nodes.ts';
import type { FigmaTabPool } from '../figma/figma-tab-pool.ts';
import { registerDownloadAssetTool } from './tools/download-asset.ts';
import { registerGetFileNameTool } from './tools/get-file-name.ts';
import { registerGetScreenshotTool } from './tools/get-screenshot.ts';

export interface ToolDeps {
  tabs: FigmaTabPool;
  nodes: FigmaNodes;
  assets: AssetStore;
}

export function createMcpServer(deps: ToolDeps): McpServer {
  const server = new McpServer({
    name: SERVER_NAME,
    version: SERVER_VERSION,
  });

  registerGetFileNameTool(server, deps);
  registerGetScreenshotTool(server, deps);
  registerDownloadAssetTool(server, deps);

  return server;
}
