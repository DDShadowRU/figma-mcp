import type { NodeWithContentColors } from './content-colors.ts';
import type { ElementBody, SimplifiedDesign, SimplifiedNode } from './design-document.ts';
import { maybeQuote, orderedKeys, renderFields } from './fields.ts';
import type { NodeIndex } from './node-index.ts';
import { hasCropCss, PAINT_FIELDS } from './paints.ts';

export interface RenderOptions {
  depth: number;
  reducedFrom?: number;
  collapseRepeats?: boolean;
}

// Ссылка вместо детей усложняет чтение, поэтому она должна заметно сокращать ответ.
const MIN_COLLAPSE_SAVING_CHARS = 200;
const TRUNCATED = 'children=truncated';

const STYLE_REF_FIELDS = ['layout', 'fills', 'strokes', 'effects', 'textStyle'] as const;
const INLINE_TEXT_STYLE = /\{(ts\d+)\}/g;

function usedEntries<T>(record: Record<string, T>, used: Set<string>): [string, T][] {
  return Object.entries(record).filter(([key]) => used.has(key));
}

function renderDefinition(id: string, { id: _id, ...fields }: { id: string }): string {
  return [id, ...renderFields(fields)].join(' ');
}

export class TreeWriter {
  readonly #design: SimplifiedDesign;
  readonly #index: NodeIndex;
  readonly #options: RenderOptions;
  readonly #nodeLines: string[] = [];
  readonly #styles = new Set<string>();
  readonly #elements = new Set<string>();
  readonly #components = new Set<string>();
  readonly #firstWithChildren = new Map<number, string>();
  #truncated = false;
  #collapsed = false;
  #layeredPaints = false;
  #hasCrop = false;

  constructor(design: SimplifiedDesign, index: NodeIndex, options: RenderOptions) {
    this.#design = design;
    this.#index = index;
    this.#options = options;
  }

  write(): string {
    for (const node of this.#design.nodes) {
      this.#writeNode(node, 0);
    }
    for (const id of this.#elements) {
      const body = this.#design.elements[id];
      if (body) {
        this.#collectRefs(body);
      }
    }

    const sections: string[] = [];
    const header = this.#headerLines();
    if (header.length > 0) {
      sections.push(header.join('\n'));
    }
    this.#pushSection(sections, 'STYLES', this.#styleLines());
    this.#pushSection(sections, 'ELEMENTS', this.#elementLines());
    this.#pushSection(sections, 'COMPONENTS', this.#componentLines());
    this.#pushSection(sections, 'COMPONENT_SETS', this.#componentSetLines());
    this.#pushSection(sections, 'NODES', this.#nodeLines);

    return sections.join('\n\n') + '\n';
  }

  #headerLines(): string[] {
    const lines: string[] = [];
    if (this.#truncated) {
      const { depth, reducedFrom } = this.#options;
      lines.push(
        reducedFrom === undefined
          ? `DEPTH: ${depth}`
          : `DEPTH: ${depth}, уменьшена с ${reducedFrom} под лимит размера ответа.`,
        'Ноды с children=truncated содержат вложенные слои, запроси их через get_design.'
      );
    }
    if (this.#collapsed) {
      lines.push(
        'У нод с children=same-as:#<id> вложенные слои такие же, как у ноды #<id>, но со своими id. ' +
          'Их id можно получить, запросив саму ноду через get_design.'
      );
    }
    if (this.#layeredPaints) {
      lines.push('Слои в fills и strokes идут сверху вниз, как в CSS background.');
    }
    if (this.#hasCrop) {
      lines.push('css у fit=crop рассчитан на оригинал картинки.');
    }
    return lines;
  }

  #pushSection(sections: string[], title: string, lines: string[]): void {
    if (lines.length > 0) {
      sections.push(`${title}:\n${lines.join('\n')}`);
    }
  }

  #writeNode(node: SimplifiedNode, level: number): void {
    if (node.template !== undefined) {
      this.#elements.add(node.template);
    }
    this.#collectRefs(node);

    const line = '  '.repeat(level) + this.#index.line(node);
    const children = node.children ?? [];
    let suffix: string | undefined;
    if (children.length > 0 && level >= this.#options.depth) {
      suffix = TRUNCATED;
      this.#truncated = true;
    } else if (children.length > 0) {
      suffix = this.#sameAs(node, level);
      this.#collapsed ||= suffix !== undefined;
    }
    this.#nodeLines.push(suffix === undefined ? line : `${line} ${suffix}`);

    if (suffix === undefined) {
      for (const child of children) {
        this.#writeNode(child, level + 1);
      }
    }
  }

  #sameAs(node: SimplifiedNode, level: number): string | undefined {
    if (!this.#options.collapseRepeats) {
      return undefined;
    }
    const key = this.#index.childrenKey(node);
    if (!this.#firstWithChildren.has(key)) {
      this.#firstWithChildren.set(key, node.id);
      return undefined;
    }
    return this.#reference(node, this.#expandedChars(node.children!, level + 1));
  }

  #reference(node: SimplifiedNode, expandedChars: number): string | undefined {
    const first = this.#firstWithChildren.get(this.#index.childrenKey(node));
    if (first === undefined) {
      return undefined;
    }
    const reference = `children=same-as:#${first}`;
    return expandedChars - reference.length >= MIN_COLLAPSE_SAVING_CHARS ? reference : undefined;
  }

  // Оценка размера развёрнутых детей с учётом ссылок на уже выведенные поддеревья.
  #expandedChars(children: SimplifiedNode[], level: number): number {
    let chars = 0;
    for (const child of children) {
      chars += 2 * level + this.#index.line(child).length + 1;
      const grandchildren = child.children ?? [];
      if (grandchildren.length === 0) {
        continue;
      }
      if (level >= this.#options.depth) {
        chars += TRUNCATED.length + 1;
        continue;
      }
      const nested = this.#expandedChars(grandchildren, level + 1);
      const reference = this.#reference(child, nested);
      chars += reference === undefined ? nested : reference.length + 1;
    }
    return chars;
  }

  #collectRefs(body: ElementBody): void {
    for (const field of STYLE_REF_FIELDS) {
      const value = body[field];
      if (typeof value === 'string') {
        this.#styles.add(value);
      }
    }
    for (const color of (body as NodeWithContentColors).contentColors ?? []) {
      if (typeof color === 'string' && color in this.#design.globalVars.styles) {
        this.#styles.add(color);
      }
    }
    for (const [, id] of body.text?.matchAll(INLINE_TEXT_STYLE) ?? []) {
      this.#styles.add(id!);
    }
    if (body.componentId !== undefined) {
      this.#components.add(body.componentId);
    }
    for (const field of PAINT_FIELDS) {
      const value = body[field];
      const paints = typeof value === 'string' ? this.#design.globalVars.styles[value] : value;
      if (!Array.isArray(paints)) {
        continue;
      }
      if (paints.length > 1) {
        this.#layeredPaints = true;
      }
      if (paints.some(hasCropCss)) {
        this.#hasCrop = true;
      }
    }
  }

  #styleLines(): string[] {
    return usedEntries(this.#design.globalVars.styles, this.#styles).map(
      ([key, value]) => `${maybeQuote(key)}=${JSON.stringify(value)}`
    );
  }

  #elementLines(): string[] {
    return usedEntries(this.#design.elements, this.#elements).map(([id, body]) =>
      [id, `[${body.type ?? 'UNKNOWN'}]`, ...renderFields(body, orderedKeys(body))].join(' ')
    );
  }

  #componentLines(): string[] {
    return usedEntries(this.#design.components, this.#components).map(([id, component]) =>
      renderDefinition(id, component)
    );
  }

  #componentSetLines(): string[] {
    const used = new Set<string>();
    for (const id of this.#components) {
      const setId = this.#design.components[id]?.componentSetId;
      if (setId !== undefined) {
        used.add(setId);
      }
    }
    return usedEntries(this.#design.componentSets, used).map(([id, set]) =>
      renderDefinition(id, set)
    );
  }
}
