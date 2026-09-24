import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { PublicError } from '../../errors.ts';
import { FigmaNodeError } from '../../figma/errors.ts';
import { exportScaleSchema, MAX_EXPORT_SCALE, MIN_EXPORT_SCALE } from '../../figma/figma-nodes.ts';
import { fileKeySchema } from '../../figma/file-key.ts';
import { nodeIdSchema, normalizeNodeId } from '../../figma/node-id.ts';
import { IMAGE_FORMATS } from '../../images/image-size.ts';
import { formatError, log } from '../../logger.ts';
import { mcpTool } from '../mcp-tool.ts';
import type { ToolDeps } from '../server.ts';

const MAX_NODES = 5;

const inputSchema = {
  fileKey: fileKeySchema.describe('Ключ файла Figma'),
  nodes: z
    .array(nodeIdSchema)
    .min(1)
    .max(MAX_NODES)
    .describe(`Идентификаторы нод: 1:23 или 1-23, не больше ${MAX_NODES} за вызов`),
  format: z.enum(IMAGE_FORMATS).describe('Формат файлов'),
  scale: exportScaleSchema
    .default(1)
    .describe(
      `Масштаб от ${MIN_EXPORT_SCALE} до ${MAX_EXPORT_SCALE} для png и jpg, для svg не используется`
    ),
};

const outputSchema = {
  assets: z.array(
    z.object({
      nodeId: z.string(),
      path: z.string().describe('Абсолютный путь к файлу'),
      width: z.number().describe('Ширина картинки в пикселях, для svg из атрибута width'),
      height: z.number().describe('Высота картинки в пикселях, для svg из атрибута height'),
      bytes: z.number().describe('Размер файла в байтах'),
    })
  ),
  failed: z.array(z.object({ nodeId: z.string(), error: z.string() })),
};

type Output = z.infer<z.ZodObject<typeof outputSchema>>;

export function registerDownloadAssetTool(server: McpServer, { nodes, assets }: ToolDeps): void {
  server.registerTool(
    'download_asset',
    {
      title: 'Экспорт ассетов',
      description:
        'Экспортирует ноды Figma в PNG, JPG или SVG и сохраняет файлы на диск. Возвращает пути к файлам. Слои IMAGE-SVG из get_design выгружай в svg.',
      inputSchema,
      outputSchema,
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
      },
    },
    mcpTool('download_asset', async ({ fileKey, nodes: nodeIds, format, scale }) => {
      const saved: Output['assets'] = [];
      const failed: Output['failed'] = [];

      for (const nodeId of new Set(nodeIds.map(normalizeNodeId))) {
        try {
          const node = await nodes.inspectRenderable(fileKey, nodeId);
          const image = await nodes.export(fileKey, node, { format, scale });
          const path = await assets.save(
            { fileKey, nodeId: node.id, name: node.name, format, scale },
            image.data
          );

          saved.push({
            nodeId: node.id,
            path,
            width: image.width,
            height: image.height,
            bytes: image.data.length,
          });
        } catch (error) {
          if (!(error instanceof FigmaNodeError)) {
            throw error;
          }
          log(`download_asset ${fileKey} ${nodeId}: ${formatError(error)}`);
          failed.push({ nodeId, error: error.message });
        }
      }

      if (saved.length === 0) {
        throw new PublicError(failed.map(({ error }) => error).join('\n'));
      }

      return { structured: { assets: saved, failed } };
    })
  );
}
