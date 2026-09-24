import type { CallToolResult, ContentBlock } from '@modelcontextprotocol/sdk/types.js';
import { PublicError } from '../errors.ts';
import { formatError, log } from '../logger.ts';

export const INTERNAL_ERROR = 'Внутренняя ошибка сервера figma-mcp, попробуй ещё раз.';

export interface ToolResult<T extends Record<string, unknown>> {
  structured?: T;
  content?: ContentBlock[];
}

export function mcpTool<A, T extends Record<string, unknown>>(
  name: string,
  handler: (args: A) => Promise<ToolResult<T>>
): (args: A) => Promise<CallToolResult> {
  return async (args) => {
    try {
      const { structured, content = [] } = await handler(args);
      if (structured === undefined) {
        return { content };
      }

      return {
        content: [...content, { type: 'text', text: JSON.stringify(structured) }],
        structuredContent: structured,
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
