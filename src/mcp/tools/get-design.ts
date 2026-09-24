import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { fileKeySchema } from '../../figma/file-key.ts';
import { nodeIdSchema } from '../../figma/node-id.ts';
import { mcpTool } from '../mcp-tool.ts';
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
      'Сколько уровней вложенных слоёв выводить: 0 только сама нода, 1 с прямыми детьми. По умолчанию все, пока ответ помещается в лимит'
    ),
};

export function registerGetDesignTool(server: McpServer, { design }: ToolDeps): void {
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
    },
    mcpTool('get_design', async ({ fileKey, nodeId, depth }) => {
      const text = await design.get(fileKey, nodeId, depth);
      return { content: [{ type: 'text', text }] };
    })
  );
}
