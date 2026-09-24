import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { SERVER_NAME, SERVER_VERSION } from '../config.ts';
import type { FigmaImages } from '../figma/figma-images.ts';
import type { FigmaNodes } from '../figma/figma-nodes.ts';
import type { AssetStore } from '../images/asset-store.ts';
import { registerDownloadAssetTool } from './tools/download-asset.ts';
import { registerDownloadImageFillTool } from './tools/download-image-fill.ts';
import { registerGetDesignTool } from './tools/get-design.ts';
import { registerGetScreenshotTool } from './tools/get-screenshot.ts';

export interface ToolDeps {
  nodes: FigmaNodes;
  images: FigmaImages;
  assets: AssetStore;
}

export function createMcpServer(deps: ToolDeps): McpServer {
  const server = new McpServer({
    name: SERVER_NAME,
    version: SERVER_VERSION,
  });

  registerGetScreenshotTool(server, deps);
  registerDownloadAssetTool(server, deps);
  registerDownloadImageFillTool(server, deps);
  registerGetDesignTool(server, deps);

  return server;
}
