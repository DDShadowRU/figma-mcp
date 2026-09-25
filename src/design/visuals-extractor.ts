import { visualsExtractor, type ExtractorFn } from 'figma-developer-mcp';
import { round, type Size } from '../geometry.ts';
import { formatPaints, isLibraryPaint, PAINT_FIELDS, type RawPaint } from './paints.ts';
import { boundingBox, type RawNode } from './raw-node.ts';
import type { StyleRegistry } from './style-registry.ts';

function paintsOf(node: RawNode, field: string): RawPaint[] | undefined {
  const value = (node as Record<string, unknown>)[field];
  return Array.isArray(value) ? value : undefined;
}

// figma-developer-mcp бросает исключение на незнакомом типе заливки и роняет
// весь get_design, поэтому такие слои от неё прячем и выводим сами.
function withoutUnknownPaints(node: RawNode): RawNode {
  let copy: Record<string, unknown> | undefined;
  for (const field of PAINT_FIELDS) {
    const paints = paintsOf(node, field);
    if (paints && !paints.every(isLibraryPaint)) {
      copy ??= { ...node };
      copy[field] = paints.filter(isLibraryPaint);
    }
  }
  return (copy ?? node) as RawNode;
}

// JSON_REST_V1 не отдаёт собственный размер ноды, а рамка повёрнутой ноды
// не совпадает с системой координат её заливки.
function paintBox(node: RawNode): Size | undefined {
  const rotated = 'rotation' in node && typeof node.rotation === 'number' && node.rotation !== 0;
  return rotated ? undefined : boundingBox(node);
}

export function createVisualsExtractor(styles: StyleRegistry): ExtractorFn {
  return (node, result, context) => {
    visualsExtractor(withoutUnknownPaints(node), result, context);

    const box = paintBox(node);
    for (const field of PAINT_FIELDS) {
      const paints = paintsOf(node, field);
      const formatted = paints && formatPaints(paints, box);
      if (formatted) {
        result[field] = styles.replace(node, context, field, formatted);
      }
    }

    if (result.opacity !== undefined) {
      result.opacity = round(result.opacity);
    }
  };
}
