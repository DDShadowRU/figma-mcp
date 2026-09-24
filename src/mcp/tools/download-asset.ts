import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { exportScaleSchema, MAX_EXPORT_SCALE, MIN_EXPORT_SCALE } from '../../figma/figma-nodes.ts';
import { fileKeySchema } from '../../figma/file-key.ts';
import { nodeIdSchema, normalizeNodeId } from '../../figma/node-id.ts';
import { EXPORT_FORMATS } from '../../images/image-size.ts';
import { optimizeSvg } from '../../images/svg-optimizer.ts';
import { runBatch } from '../batch.ts';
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
  format: z.enum(EXPORT_FORMATS).describe('Формат файлов'),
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
      const structured = await runBatch(
        'download_asset',
        fileKey,
        'nodeId',
        nodeIds.map(normalizeNodeId),
        async (nodeId) => {
          const node = await nodes.inspectRenderable(fileKey, nodeId);
          const image = await nodes.export(fileKey, node, { format, scale });
          const data = format === 'svg' ? optimizeSvg(image.data) : image.data;
          const path = await assets.saveNodeExport(
            { fileKey, nodeId: node.id, name: node.name, format, scale },
            data
          );

          return {
            nodeId: node.id,
            path,
            width: image.width,
            height: image.height,
            bytes: data.length,
          };
        }
      );

      return { structured };
    })
  );
}
