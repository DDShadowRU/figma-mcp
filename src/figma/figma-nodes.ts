import type { BaseNode, PluginAPI } from '@figma/plugin-typings/plugin-api-standalone.js';
import {
  FigmaNodeNotFoundError,
  FigmaNodeNotRenderableError,
  type NotRenderableReason,
} from './errors.ts';
import type { FigmaTabPool } from './figma-tab-pool.ts';
import { normalizeNodeId } from './node-id.ts';

export interface Size {
  width: number;
  height: number;
}

export interface RenderableNode {
  id: string;
  name: string;
  width: number;
  height: number;
  renderSize: Size;
}

export interface PngImage {
  data: string;
  width: number;
  height: number;
}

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

  let renderSize: Size | null = null;
  if (node.type === 'PAGE') {
    let left = Infinity;
    let top = Infinity;
    let right = -Infinity;
    let bottom = -Infinity;
    for (const child of node.children) {
      const rect = child.visible && 'absoluteRenderBounds' in child && child.absoluteRenderBounds;
      if (rect) {
        left = Math.min(left, rect.x);
        top = Math.min(top, rect.y);
        right = Math.max(right, rect.x + rect.width);
        bottom = Math.max(bottom, rect.y + rect.height);
      }
    }
    if (left < right && top < bottom) {
      renderSize = { width: right - left, height: bottom - top };
    }
  } else {
    const rect =
      ('absoluteRenderBounds' in node ? node.absoluteRenderBounds : null) ??
      node.absoluteBoundingBox;
    if (rect && rect.width > 0 && rect.height > 0) {
      renderSize = { width: rect.width, height: rect.height };
    }
  }
  if (!renderSize) {
    return { error: 'empty' };
  }

  return {
    id: node.id,
    name: node.name,
    width: 'width' in node ? node.width : renderSize.width,
    height: 'height' in node ? node.height : renderSize.height,
    renderSize,
  };
}

async function exportPngInPage(
  figma: PluginAPI,
  { nodeId, scale }: { nodeId: string; scale: number }
): Promise<PngImage | null> {
  const node = await figma.getNodeByIdAsync(nodeId);
  if (!node || !('exportAsync' in node)) {
    return null;
  }

  const bytes = await node.exportAsync({
    format: 'PNG',
    constraint: { type: 'SCALE', value: scale },
  });
  // Размеры PNG лежат в чанке IHDR сразу после 8-байтовой сигнатуры и заголовка чанка.
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  return {
    data: figma.base64Encode(bytes),
    width: view.getUint32(16),
    height: view.getUint32(20),
  };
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

  async exportPng(fileKey: string, node: RenderableNode, scale: number): Promise<PngImage> {
    const image = await this.#tabs.evaluate(fileKey, exportPngInPage, { nodeId: node.id, scale });
    if (!image) {
      throw new FigmaNodeNotFoundError(fileKey, node.id);
    }
    return image;
  }
}
