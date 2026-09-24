import { createHash } from 'node:crypto';
import {
  visualsExtractor,
  type ExtractorFn,
  type GlobalVars,
  type StyleTypes,
  type TraversalContext,
} from 'figma-developer-mcp';
import { formatPaints, isLibraryPaint, PAINT_FIELDS, type RawPaint } from './paints.ts';

type RawNode = Parameters<ExtractorFn>[0];

interface Registry {
  byValue: Map<string, string>;
  named: Map<string, string>;
}

const registries = new WeakMap<GlobalVars, Registry>();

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

function namedStyle(
  node: RawNode,
  context: TraversalContext,
  field: string
): { id: string; name: string } | undefined {
  const styles = 'styles' in node ? (node.styles as Record<string, string> | undefined) : undefined;
  const id = styles?.[field === 'fills' ? 'fill' : 'stroke'];
  const name = id && context.extraStyles?.[id]?.name;
  return id && name ? { id, name } : undefined;
}

// Повторяет регистрацию стилей figma-developer-mcp. Именованный стиль нельзя
// просто перезаписать под ключом библиотеки: увидев чужое значение, она на
// следующей ноде заводит дубль "имя (id)", поэтому ноды связываются по имени здесь.
// Ключи, на которые после замены никто не ссылается, библиотека убирает сама.
function registerStyle(
  node: RawNode,
  context: TraversalContext,
  field: string,
  value: unknown[]
): string {
  const { globalVars } = context;
  let registry = registries.get(globalVars);
  if (!registry) {
    registry = { byValue: new Map(), named: new Map() };
    registries.set(globalVars, registry);
  }
  const json = JSON.stringify(value);

  const named = namedStyle(node, context, field);
  if (named) {
    const existing = registry.named.get(named.name);
    const key =
      existing === undefined || existing === json ? named.name : `${named.name} (${named.id})`;
    registry.named.set(key, json);
    globalVars.styles[key] = value as StyleTypes;
    return key;
  }

  const known = registry.byValue.get(json);
  if (known) {
    return known;
  }

  const hash = createHash('sha1').update(json).digest('hex');
  let length = 8;
  let key = `fill_${hash.slice(0, length)}`;
  while (globalVars.styles[key] !== undefined && length < hash.length) {
    length += 4;
    key = `fill_${hash.slice(0, length)}`;
  }
  globalVars.styles[key] = value as StyleTypes;
  registry.byValue.set(json, key);
  return key;
}

export const visualsWithPaintsExtractor: ExtractorFn = (node, result, context) => {
  visualsExtractor(withoutUnknownPaints(node), result, context);

  for (const field of PAINT_FIELDS) {
    const paints = paintsOf(node, field);
    const formatted = paints && formatPaints(paints);
    if (!formatted) {
      continue;
    }
    result[field] = registerStyle(node, context, field, formatted);
  }
};
