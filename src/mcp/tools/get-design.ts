import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { DESIGN_MAX_CHARS } from '../../config.ts';
import { DesignDocument } from '../../design/design-document.ts';
import { fileKeySchema, nodeIdSchema } from '../../figma/identifiers.ts';
import { toolHandler } from '../tool-handler.ts';
import type { ToolDeps } from '../server.ts';

const inputSchema = {
  fileKey: fileKeySchema.describe('Ключ файла Figma'),
  nodeId: nodeIdSchema.describe('Идентификатор ноды: 1:23 или 1-23'),
  depth: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe(
      'Сколько уровней вложенных слоёв выводить: 0 только сама нода, 1 с прямыми детьми. ' +
        'Без него глубина сама подбирается под лимит ответа, задавай только если нужно меньше'
    ),
};

export function registerGetDesignTool(server: McpServer, { nodes }: ToolDeps): void {
  server.registerTool(
    'get_design',
    {
      title: 'Структура макета',
      description:
        'Возвращает структуру макета Figma: дерево слоёв с раскладкой, стилями, текстами и компонентами.',
      inputSchema,
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
      },
      _meta: { 'anthropic/maxResultSizeChars': DESIGN_MAX_CHARS },
    },
    toolHandler('get_design', async ({ fileKey, nodeId, depth }) => {
      const document = await DesignDocument.fromExport(await nodes.exportDesign(fileKey, nodeId));
      const text = document.renderWithin(DESIGN_MAX_CHARS, depth);
      return { content: [{ type: 'text', text }] };
    })
  );
}
