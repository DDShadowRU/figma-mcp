import type {
  BaseNode,
  PluginAPI,
  Rect,
  SceneNode,
} from '@figma/plugin-typings/plugin-api-standalone.js';
import { z } from 'zod';
import type { Size } from '../geometry.ts';
import { readImageSize, type ExportFormat } from '../images/image-format.ts';
import {
  FigmaDesignUnavailableError,
  FigmaNodeExportError,
  FigmaNodeNotFoundError,
  FigmaNodeNotRenderableError,
  type DesignUnavailableReason,
  type NotRenderableReason,
} from './errors.ts';
import type { FigmaTabPool } from './figma-tab.ts';
import { normalizeNodeId } from './identifiers.ts';

export const MIN_EXPORT_SCALE = 0.01;
export const MAX_EXPORT_SCALE = 4;

export const exportScaleSchema = z.number().min(MIN_EXPORT_SCALE).max(MAX_EXPORT_SCALE);

export interface RenderableNode {
  id: string;
  name: string;
  width: number;
  height: number;
  renderSize: Size;
}

export interface ExportOptions {
  format: ExportFormat;
  scale: number;
}

export interface ExportedImage extends Size {
  data: Buffer;
}

export interface ExportedDesign {
  nodeId: string;
  data: unknown;
}

const PLUGIN_EXPORT_FORMATS = { png: 'PNG', jpg: 'JPG', svg: 'SVG' } as const;

// In-page функции сериализуются через toString и выполняются во вкладке Figma,
// поэтому не могут ссылаться на импорты и другие функции модуля.

async function inspectRenderableInPage(
  figma: PluginAPI,
  nodeId: string
): Promise<RenderableNode | { error: 'not-found' | NotRenderableReason }> {
  const node = await figma.getNodeByIdAsync(nodeId);
  if (!node) {
    return { error: 'not-found' };
  }
  if (!('exportAsync' in node)) {
    return { error: 'not-exportable' };
  }
  for (let current: BaseNode | null = node; current; current = current.parent) {
    if ('visible' in current && !current.visible) {
      return { error: 'hidden' };
    }
  }

  type Bounded = SceneNode | { visible?: boolean; absoluteRenderBounds: Rect | null };
  const renderBounds = (scene: Bounded): Rect | null =>
    'absoluteRenderBounds' in scene ? scene.absoluteRenderBounds : scene.absoluteBoundingBox;

  let layers: readonly Bounded[];
  if (node.type !== 'PAGE') {
    layers = [node];
  } else {
    try {
      layers = node.children;
    } catch {
      // Plugin API не может перечислить детей страницы, если среди них есть слой
      // незнакомого ему типа. JSON-экспорт такие слои пропускает.
      const json = (await node.exportAsync({ format: 'JSON_REST_V1' })) as {
        document: { children: Bounded[] };
      };
      layers = json.document.children;
    }
  }
  const rects = layers.filter((layer) => layer.visible !== false).map(renderBounds);

  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const rect of rects) {
    if (rect) {
      left = Math.min(left, rect.x);
      top = Math.min(top, rect.y);
      right = Math.max(right, rect.x + rect.width);
      bottom = Math.max(bottom, rect.y + rect.height);
    }
  }
  if (!(left < right && top < bottom)) {
    return { error: 'empty' };
  }
  const renderSize: Size = { width: right - left, height: bottom - top };

  return {
    id: node.id,
    name: node.name,
    width: 'width' in node ? node.width : renderSize.width,
    height: 'height' in node ? node.height : renderSize.height,
    renderSize,
  };
}

async function exportImageInPage(
  figma: PluginAPI,
  { nodeId, format, scale }: { nodeId: string; format: 'PNG' | 'JPG' | 'SVG'; scale: number }
): Promise<
  { data: string } | { error: 'not-found' } | { error: 'export-failed'; message: string }
> {
  const node = await figma.getNodeByIdAsync(nodeId);
  if (!node || !('exportAsync' in node)) {
    return { error: 'not-found' };
  }

  try {
    const bytes =
      format === 'SVG'
        ? await node.exportAsync({ format })
        : await node.exportAsync({ format, constraint: { type: 'SCALE', value: scale } });

    return { data: figma.base64Encode(bytes) };
  } catch (error) {
    return { error: 'export-failed', message: String(error) };
  }
}

// Объект отдаётся строкой: сериализация CDP для объектов в разы медленнее JSON.stringify,
// на странице из сотен экранов это секунды.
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

export class FigmaNodes {
  readonly #tabs: FigmaTabPool;

  constructor(tabs: FigmaTabPool) {
    this.#tabs = tabs;
  }

  async inspectRenderable(fileKey: string, nodeId: string): Promise<RenderableNode> {
    const id = normalizeNodeId(nodeId);
    const result = await this.#tabs.evaluate(fileKey, inspectRenderableInPage, id);
    if ('error' in result) {
      throw result.error === 'not-found'
        ? new FigmaNodeNotFoundError(fileKey, id)
        : new FigmaNodeNotRenderableError(id, result.error);
    }
    return result;
  }

  async exportImage(
    fileKey: string,
    node: RenderableNode,
    { format, scale }: ExportOptions
  ): Promise<ExportedImage> {
    const result = await this.#tabs.evaluate(fileKey, exportImageInPage, {
      nodeId: node.id,
      format: PLUGIN_EXPORT_FORMATS[format],
      scale,
    });
    if ('error' in result) {
      throw result.error === 'not-found'
        ? new FigmaNodeNotFoundError(fileKey, node.id)
        : new FigmaNodeExportError(node.id, [result.message]);
    }

    const data = Buffer.from(result.data, 'base64');
    try {
      return { data, ...readImageSize(format, data) };
    } catch (error) {
      throw new FigmaNodeExportError(node.id, [], { cause: error });
    }
  }

  async exportDesign(fileKey: string, nodeId: string): Promise<ExportedDesign> {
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
