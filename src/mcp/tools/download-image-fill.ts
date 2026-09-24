import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { imageRefSchema } from '../../figma/figma-images.ts';
import { fileKeySchema } from '../../figma/file-key.ts';
import { runBatch } from '../batch.ts';
import { mcpTool } from '../mcp-tool.ts';
import type { ToolDeps } from '../server.ts';

const MAX_IMAGES = 5;

const inputSchema = {
  fileKey: fileKeySchema.describe('Ключ файла Figma'),
  imageRefs: z
    .array(imageRefSchema)
    .min(1)
    .max(MAX_IMAGES)
    .describe(`imageRef картинок из fills в get_design, не больше ${MAX_IMAGES} за вызов`),
};

const outputSchema = {
  assets: z.array(
    z.object({
      imageRef: z.string(),
      path: z.string().describe('Абсолютный путь к файлу'),
      format: z.string().describe('Формат оригинала: png, jpg, gif или webp'),
      width: z.number().describe('Ширина оригинала в пикселях'),
      height: z.number().describe('Высота оригинала в пикселях'),
      bytes: z.number().describe('Размер файла в байтах'),
    })
  ),
  failed: z.array(z.object({ imageRef: z.string(), error: z.string() })),
};

export function registerDownloadImageFillTool(
  server: McpServer,
  { images, assets }: ToolDeps
): void {
  server.registerTool(
    'download_image_fill',
    {
      title: 'Картинки из заливок',
      description:
        'Скачивает оригиналы картинок из fills по imageRef из get_design, без кропа, фильтров и стилей ноды. Возвращает пути к файлам.',
      inputSchema,
      outputSchema,
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
      },
    },
    mcpTool('download_image_fill', async ({ fileKey, imageRefs }) => {
      const structured = await runBatch(
        'download_image_fill',
        fileKey,
        'imageRef',
        imageRefs,
        async (imageRef) => {
          const image = await images.read(fileKey, imageRef);
          const path = await assets.saveImageFill(
            { fileKey, imageRef, format: image.format },
            image.data
          );

          return {
            imageRef,
            path,
            format: image.format,
            width: image.width,
            height: image.height,
            bytes: image.data.length,
          };
        }
      );

      return { structured };
    })
  );
}
