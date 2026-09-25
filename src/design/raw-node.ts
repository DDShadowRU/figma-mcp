import type { ExtractorFn } from 'figma-developer-mcp';
import type { Size } from '../geometry.ts';

export type RawNode = Parameters<ExtractorFn>[0];

export function boundingBox(node: RawNode): Size | undefined {
  return ('absoluteBoundingBox' in node && node.absoluteBoundingBox) || undefined;
}
