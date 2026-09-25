import { createHash } from 'node:crypto';
import type { ExtractorFn, StyleTypes, TraversalContext } from 'figma-developer-mcp';
import type { RawNode } from './raw-node.ts';

const STYLE_FIELDS = {
  fills: { styleKeys: ['fill', 'fills'], prefix: 'fill' },
  strokes: { styleKeys: ['stroke', 'strokes'], prefix: 'fill' },
  textStyle: { styleKeys: ['text', 'typography'], prefix: 'style' },
} as const;

type StyleField = keyof typeof STYLE_FIELDS;

function namedStyle(
  node: RawNode,
  context: TraversalContext,
  styleKeys: readonly string[]
): string | undefined {
  const styles = 'styles' in node ? (node.styles as Record<string, string> | undefined) : undefined;
  for (const key of styleKeys) {
    const id = styles?.[key];
    const name = id && context.extraStyles?.[id]?.name;
    if (name) {
      return name;
    }
  }
  return undefined;
}

export class StyleRegistry {
  // Не globalVars: туда библиотека пишет значение текущей ноды ещё до замены.
  readonly #values = new Map<string, string>();
  readonly #assigned = new Map<string, Map<string, string>>();
  readonly #lastVariant = new Map<string, number>();

  readonly extractor: ExtractorFn = (_node, result, { globalVars }) => {
    for (const field of Object.keys(STYLE_FIELDS) as StyleField[]) {
      const key = result[field];
      if (typeof key === 'string' && !this.#values.has(key)) {
        this.#values.set(key, JSON.stringify(globalVars.styles[key]));
      }
    }
  };

  replace(node: RawNode, context: TraversalContext, field: StyleField, value: unknown): string {
    const { styleKeys, prefix } = STYLE_FIELDS[field];
    const name = namedStyle(node, context, styleKeys);
    const json = JSON.stringify(value);

    const base = name ?? prefix;
    let assigned = this.#assigned.get(base);
    if (!assigned) {
      assigned = new Map();
      this.#assigned.set(base, assigned);
    }
    const known = assigned.get(json);
    if (known) {
      return known;
    }

    let key: string;
    if (name) {
      key = this.#variantKey(name, json);
      context.traversalState.namedStyleKeys.add(key);
    } else {
      key = this.#hashKey(prefix, json);
    }
    context.globalVars.styles[key] = value as StyleTypes;
    this.#values.set(key, json);
    assigned.set(json, key);
    return key;
  }

  #isFree(key: string, json: string): boolean {
    const taken = this.#values.get(key);
    return taken === undefined || taken === json;
  }

  #variantKey(name: string, json: string): string {
    if (this.#isFree(name, json)) {
      return name;
    }
    const variant = (this.#lastVariant.get(name) ?? 1) + 1;
    this.#lastVariant.set(name, variant);
    return `${name} (${variant})`;
  }

  #hashKey(prefix: string, json: string): string {
    const hash = createHash('sha1').update(json).digest('hex');
    let length = 8;
    let key = `${prefix}_${hash.slice(0, length)}`;
    while (!this.#isFree(key, json) && length < hash.length) {
      length += 4;
      key = `${prefix}_${hash.slice(0, length)}`;
    }
    return key;
  }
}
