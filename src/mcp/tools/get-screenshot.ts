import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { exportScaleSchema, MAX_EXPORT_SCALE, MIN_EXPORT_SCALE } from '../../figma/figma-nodes.ts';
import { fileKeySchema } from '../../figma/file-key.ts';
import { nodeIdSchema } from '../../figma/node-id.ts';
import type { Size } from '../../images/image-size.ts';
import { mcpTool } from '../mcp-tool.ts';
import type { ToolDeps } from '../server.ts';

// Vision-модели Claude ужимают картинки примерно до 1568px по длинной стороне,
// а картинки больше 8000px или 5 МБ отвергаются API.
const AUTO_TARGET_SIZE = 1568;
const MAX_IMAGE_SIZE = 4096;

const inputSchema = {
  fileKey: fileKeySchema.describe('Ключ файла Figma'),
  nodeId: nodeIdSchema.describe('Идентификатор ноды: 1:23 или 1-23'),
  scale: exportScaleSchema
    .optional()
    .describe(
      `Масштаб рендера от ${MIN_EXPORT_SCALE} до ${MAX_EXPORT_SCALE}. По умолчанию подбирается так, чтобы длинная сторона была около ${AUTO_TARGET_SIZE}px`
    ),
};

const outputSchema = {
  node: z
    .object({ id: z.string(), name: z.string(), width: z.number(), height: z.number() })
    .describe('Нода и её размеры в единицах макета'),
  image: z
    .object({ width: z.number(), height: z.number(), scale: z.number() })
    .describe('Размер PNG в пикселях и фактический масштаб'),
};

function resolveScale({ width, height }: Size, requested: number | undefined): number {
  const longest = Math.max(width, height);
  const scale = requested ?? Math.min(AUTO_TARGET_SIZE / longest, MAX_EXPORT_SCALE);
  const capped = Math.min(scale, MAX_IMAGE_SIZE / longest);

  return Math.max(Math.floor(capped * 100) / 100, MIN_EXPORT_SCALE);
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
      const image = await nodes.export(fileKey, node, { format: 'png', scale });

      return {
        structured: {
          node: {
            id: node.id,
            name: node.name,
            width: round(node.width),
            height: round(node.height),
          },
          image: { width: image.width, height: image.height, scale },
        },
        content: [{ type: 'image', data: image.data.toString('base64'), mimeType: 'image/png' }],
      };
    })
  );
}
