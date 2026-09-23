import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { fileKeySchema } from '../../figma/file-key.ts';
import { mcpTool } from '../mcp-tool.ts';
import type { ToolDeps } from '../server.ts';

const inputSchema = {
  fileKey: fileKeySchema.describe('Ключ файла Figma'),
};

const outputSchema = {
  fileKey: z.string(),
  name: z.string(),
};

export function registerGetFileNameTool(server: McpServer, { tabs }: ToolDeps): void {
  server.registerTool(
    'get_file_name',
    {
      title: 'Имя файла',
      description: 'Возвращает имя файла Figma',
      inputSchema,
      outputSchema,
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
      },
    },
    mcpTool('get_file_name', async ({ fileKey }) => {
      const name = await tabs.evaluate(fileKey, (figma) => figma.root.name);
      return { structured: { fileKey, name } };
    })
  );
}
