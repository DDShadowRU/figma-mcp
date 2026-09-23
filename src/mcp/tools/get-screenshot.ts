import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { Size } from '../../figma/figma-nodes.ts';
import { fileKeySchema } from '../../figma/file-key.ts';
import { nodeIdSchema } from '../../figma/node-id.ts';
import { mcpTool } from '../mcp-tool.ts';
import type { ToolDeps } from '../server.ts';

// Vision-модели Claude ужимают картинки примерно до 1568px по длинной стороне,
// а картинки больше 8000px или 5 МБ отвергаются API.
const AUTO_TARGET_SIZE = 1568;
const MIN_SCALE = 0.01;
const MAX_SCALE = 4;
const MAX_IMAGE_SIZE = 4096;

const inputSchema = {
  fileKey: fileKeySchema.describe('Ключ файла Figma'),
  nodeId: nodeIdSchema.describe('Идентификатор ноды: 1:23 или 1-23'),
  scale: z
    .number()
    .min(MIN_SCALE)
    .max(MAX_SCALE)
    .optional()
    .describe(
      `Масштаб рендера от ${MIN_SCALE} до ${MAX_SCALE}. По умолчанию подбирается так, чтобы длинная сторона была около ${AUTO_TARGET_SIZE}px`
    ),
};

const outputSchema = {
  nodeId: z.string(),
  name: z.string(),
  width: z.number().describe('Ширина ноды в единицах макета'),
  height: z.number().describe('Высота ноды в единицах макета'),
  image: z
    .object({ width: z.number(), height: z.number(), scale: z.number() })
    .describe('Размер картинки в пикселях и фактический масштаб'),
};

function resolveScale({ width, height }: Size, requested: number | undefined): number {
  const longest = Math.max(width, height);
  const scale = requested ?? Math.min(AUTO_TARGET_SIZE / longest, MAX_SCALE);
  const capped = Math.min(scale, MAX_IMAGE_SIZE / longest);

  return Math.max(Math.floor(capped * 100) / 100, MIN_SCALE);
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

export function registerGetScreenshotTool(server: McpServer, { nodes }: ToolDeps): void {
  server.registerTool(
    'get_screenshot',
    {
      title: 'Скриншот ноды',
      description: 'Рендерит ноду Figma в PNG.',
      inputSchema,
      outputSchema,
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
      },
    },
    mcpTool('get_screenshot', async ({ fileKey, nodeId, scale: requestedScale }) => {
      const node = await nodes.inspectRenderable(fileKey, nodeId);
      const scale = resolveScale(node.renderSize, requestedScale);
      const image = await nodes.exportPng(fileKey, node, scale);

      return {
        structured: {
          nodeId: node.id,
          name: node.name,
          width: round(node.width),
          height: round(node.height),
          image: { width: image.width, height: image.height, scale },
        },
        content: [{ type: 'image', data: image.data, mimeType: 'image/png' }],
      };
    })
  );
}
