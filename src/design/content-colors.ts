import {
  collapseSvgContainers,
  type ExtractorFn,
  type GlobalVars,
  type TraversalOptions,
} from 'figma-developer-mcp';
import type { SimplifiedDesign, SimplifiedNode } from './design-document.ts';
import { PAINT_FIELDS } from './paints.ts';

type AfterChildren = NonNullable<TraversalOptions['afterChildren']>;

export type NodeWithContentColors = SimplifiedNode & { contentColors?: unknown[] };

// collapseSvgContainers выбрасывает детей схлопнутого контейнера вместе с их
// заливками, и агент не видит цвет иконки. Цвета детей сохраняются в contentColors.
export class ContentColors {
  #styles: GlobalVars['styles'] = {};
  #namedKeys = new Set<string>();
  readonly #usedNamedKeys = new Set<string>();

  readonly extractor: ExtractorFn = (_node, _result, { globalVars, traversalState }) => {
    this.#styles = globalVars.styles;
    this.#namedKeys = traversalState.namedStyleKeys;
  };

  readonly afterChildren: AfterChildren = (node, result, children) => {
    const kept = collapseSvgContainers(node, result, children);
    if (kept.length === 0 && node.type !== 'BOOLEAN_OPERATION') {
      const colors = this.#collect(children);
      if (colors.length > 0) {
        (result as NodeWithContentColors).contentColors = colors;
      }
    }
    return kept;
  };

  restoreNamedStyles(design: SimplifiedDesign): void {
    for (const key of this.#usedNamedKeys) {
      design.globalVars.styles[key] ??= this.#styles[key]!;
    }
  }

  #collect(children: NodeWithContentColors[]): unknown[] {
    const colors = new Map<string, unknown>();
    const add = (color: unknown) => colors.set(JSON.stringify(color), color);

    for (const child of children) {
      if (child.opacity === 0) {
        continue;
      }
      for (const field of PAINT_FIELDS) {
        const key = child[field];
        if (typeof key !== 'string') {
          continue;
        }
        if (this.#namedKeys.has(key)) {
          this.#usedNamedKeys.add(key);
          add(key);
        } else {
          const paints = this.#styles[key];
          if (Array.isArray(paints)) {
            paints.forEach(add);
          }
        }
      }
      child.contentColors?.forEach(add);
    }
    return [...colors.values()];
  }
}
