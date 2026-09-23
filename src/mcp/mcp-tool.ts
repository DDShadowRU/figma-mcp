import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { PublicError } from '../errors.ts';
import { formatError, log } from '../logger.ts';

const INTERNAL_ERROR = 'Внутренняя ошибка сервера figma-mcp, попробуй ещё раз.';

export function mcpTool<A, T extends Record<string, unknown>>(
  name: string,
  handler: (args: A) => Promise<T>
): (args: A) => Promise<CallToolResult> {
  return async (args) => {
    try {
      const result = await handler(args);

      return {
        content: [{ type: 'text', text: JSON.stringify(result) }],
        structuredContent: result,
      };
    } catch (error) {
      log(`${name} failed: ${formatError(error)}`);

      return {
        content: [
          { type: 'text', text: error instanceof PublicError ? error.message : INTERNAL_ERROR },
        ],
        isError: true,
      };
    }
  };
}
