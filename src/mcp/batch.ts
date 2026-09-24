import { PublicError } from '../errors.ts';
import { FigmaItemError } from '../figma/errors.ts';
import { formatError, log } from '../logger.ts';

export async function runBatch<K extends string, R>(
  tool: string,
  fileKey: string,
  idKey: K,
  ids: Iterable<string>,
  handle: (id: string) => Promise<R>
): Promise<{ assets: R[]; failed: (Record<K, string> & { error: string })[] }> {
  const assets: R[] = [];
  const failed: (Record<K, string> & { error: string })[] = [];

  for (const id of new Set(ids)) {
    try {
      assets.push(await handle(id));
    } catch (error) {
      if (!(error instanceof FigmaItemError)) {
        throw error;
      }
      log(`${tool} ${fileKey} ${id}: ${formatError(error)}`);
      failed.push({ [idKey]: id, error: error.message } as Record<K, string> & { error: string });
    }
  }

  if (assets.length === 0) {
    throw new PublicError(failed.map(({ error }) => error).join('\n'));
  }
  return { assets, failed };
}
