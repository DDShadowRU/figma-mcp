import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

const outputSchema = {
  hello: z.string(),
};

export function registerGetFileNameTool(server: McpServer): void {
  server.registerTool(
    'get_file_name',
    {
      title: 'Имя файла',
      description: 'Возвращает имя файла',
      outputSchema,
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
      },
    },
    async () => {
      const result = { hello: 'world' };
      return {
        content: [{ type: 'text', text: JSON.stringify(result) }],
        structuredContent: result,
      };
    }
  );
}
