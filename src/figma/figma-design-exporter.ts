import type { PluginAPI } from '@figma/plugin-typings/plugin-api-standalone.js';
import {
  FigmaDesignUnavailableError,
  FigmaNodeExportError,
  FigmaNodeNotFoundError,
  type DesignUnavailableReason,
} from './errors.ts';
import type { FigmaTabPool } from './figma-tab-pool.ts';
import { normalizeNodeId } from './node-id.ts';

export interface ExportedDesign {
  nodeId: string;
  data: unknown;
}

async function exportDesignInPage(
  figma: PluginAPI,
  nodeId: string
): Promise<
  | { id: string; json: string }
  | { error: 'not-found' | DesignUnavailableReason }
  | { error: 'export-failed'; message: string }
> {
  const node = await figma.getNodeByIdAsync(nodeId);
  if (!node) {
    return { error: 'not-found' };
  }
  if (!('exportAsync' in node)) {
    return { error: 'not-exportable' };
  }
  if ('visible' in node && !node.visible) {
    return { error: 'hidden' };
  }

  try {
    const data = await node.exportAsync({ format: 'JSON_REST_V1' });
    return { id: node.id, json: JSON.stringify(data) };
  } catch (error) {
    return { error: 'export-failed', message: String(error) };
  }
}

export class FigmaDesignExporter {
  readonly #tabs: FigmaTabPool;

  constructor(tabs: FigmaTabPool) {
    this.#tabs = tabs;
  }

  async export(fileKey: string, nodeId: string): Promise<ExportedDesign> {
    const id = normalizeNodeId(nodeId);
    const result = await this.#tabs.evaluate(fileKey, exportDesignInPage, id);
    if ('error' in result) {
      switch (result.error) {
        case 'not-found':
          throw new FigmaNodeNotFoundError(fileKey, id);
        case 'export-failed':
          throw new FigmaNodeExportError(id, [result.message]);
        default:
          throw new FigmaDesignUnavailableError(id, result.error);
      }
    }

    return { nodeId: result.id, data: JSON.parse(result.json) };
  }
}
