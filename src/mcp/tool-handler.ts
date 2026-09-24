import type { CallToolResult, ContentBlock } from '@modelcontextprotocol/sdk/types.js';
import { ItemError, PublicError } from '../errors.ts';
import { formatError, log } from '../logger.ts';

export const INTERNAL_ERROR = 'Внутренняя ошибка сервера figma-mcp, попробуй ещё раз.';

export interface ToolResult<T extends Record<string, unknown>> {
  structured?: T;
  content?: ContentBlock[];
}

export function toolHandler<A, T extends Record<string, unknown>>(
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

interface BatchOptions<K extends string> {
  tool: string;
  fileKey: string;
  idKey: K;
  ids: Iterable<string>;
}

type BatchFailure<K extends string> = Record<K, string> & { error: string };

export async function runBatch<K extends string, R>(
  { tool, fileKey, idKey, ids }: BatchOptions<K>,
  handle: (id: string) => Promise<R>
): Promise<{ assets: R[]; failed: BatchFailure<K>[] }> {
  const assets: R[] = [];
  const failed: BatchFailure<K>[] = [];

  for (const id of new Set(ids)) {
    try {
      assets.push(await handle(id));
    } catch (error) {
      if (!(error instanceof ItemError)) {
        throw error;
      }
      log(`${tool} ${fileKey} ${id}: ${formatError(error)}`);
      failed.push({ [idKey]: id, error: error.message } as BatchFailure<K>);
    }
  }

  if (assets.length === 0) {
    throw new PublicError(failed.map(({ error }) => error).join('\n'));
  }
  return { assets, failed };
}
