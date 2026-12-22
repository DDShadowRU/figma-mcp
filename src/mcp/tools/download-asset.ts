import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { exportScaleSchema, MAX_EXPORT_SCALE, MIN_EXPORT_SCALE } from '../../figma/figma-nodes.ts';
import { fileKeySchema, nodeIdSchema, normalizeNodeId } from '../../figma/identifiers.ts';
import { FigmaNodeExportError } from '../../figma/errors.ts';
import { ASSET_FORMATS, type AssetFormat } from '../../images/image-format.ts';
import { optimizeSvg } from '../../images/svg-optimizer.ts';
import { toVectorDrawable, type VectorDrawable } from '../../images/vector-drawable.ts';
import { runBatch, toolHandler } from '../tool-handler.ts';
import type { ToolDeps } from '../server.ts';

const MAX_NODES = 20;

const inputSchema = {
  fileKey: fileKeySchema.describe('Ключ файла Figma'),
  nodes: z
    .array(nodeIdSchema)
    .min(1)
    .max(MAX_NODES)
    .describe(`Идентификаторы нод: 1:23 или 1-23, не больше ${MAX_NODES} за вызов`),
  format: z.enum(ASSET_FORMATS).describe('Формат файлов'),
  scale: exportScaleSchema
    .default(1)
    .describe(
      `Масштаб от ${MIN_EXPORT_SCALE} до ${MAX_EXPORT_SCALE} для png и jpg, для svg и drawable не используется`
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
      warnings: z
        .array(z.string())
        .optional()
        .describe('Что из макета не удалось перенести в drawable'),
    })
  ),
  failed: z.array(z.object({ nodeId: z.string(), error: z.string() })),
};

function encodeAsset(nodeId: string, format: AssetFormat, data: Buffer): VectorDrawable {
  if (format === 'drawable') {
    try {
      return toVectorDrawable(data);
    } catch (error) {
      throw new FigmaNodeExportError(nodeId, [], { cause: error });
    }
  }
  return { data: format === 'svg' ? optimizeSvg(data) : data };
}

export function registerDownloadAssetTool(server: McpServer, { nodes, assets }: ToolDeps): void {
  server.registerTool(
    'download_asset',
    {
      title: 'Экспорт ассетов',
      description:
        'Экспортирует ноды Figma в PNG, JPG, SVG или Android VectorDrawable и сохраняет файлы на диск. Возвращает пути к файлам. Слои IMAGE-SVG из get_design выгружай в svg или drawable.',
      inputSchema,
      outputSchema,
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
      },
    },
    toolHandler('download_asset', async ({ fileKey, nodes: nodeIds, format, scale }) => {
      const structured = await runBatch(
        { tool: 'download_asset', fileKey, idKey: 'nodeId', ids: nodeIds.map(normalizeNodeId) },
        async (nodeId) => {
          const node = await nodes.inspectRenderable(fileKey, nodeId);
          const image = await nodes.exportImage(fileKey, node, {
            format: format === 'drawable' ? 'svg' : format,
            scale,
          });
          const { data, warnings } = encodeAsset(node.id, format, image.data);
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
            warnings,
          };
        }
      );

      return { structured };
    })
  );
}
