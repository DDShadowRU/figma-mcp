import type { Size } from '../geometry.ts';
import type { NodeWithContentColors } from './content-colors.ts';
import type { ElementBody, SimplifiedDesign, SimplifiedNode } from './design-document.ts';
import { hasCropCss, PAINT_FIELDS } from './paints.ts';

export interface RenderOptions {
  depth: number;
  reducedFrom?: number;
}

const FIELD_ORDER = [
  'layout',
  'fills',
  'strokes',
  'strokeWeight',
  'strokeWeights',
  'strokeAlign',
  'strokeDashes',
  'effects',
  'opacity',
  'borderRadius',
  'styles',
  'componentId',
  'componentProperties',
  'componentPropertyReferences',
  'textStyle',
  'boldWeight',
  'text',
] as const satisfies readonly (keyof ElementBody)[];

const STRUCTURAL_FIELDS = new Set(['id', 'name', 'type', 'template', 'children']);
const STYLE_REF_FIELDS = ['layout', 'fills', 'strokes', 'effects', 'textStyle'] as const;
const QUOTED_FIELDS = new Set(['name', 'text', 'description']);
const INLINE_TEXT_STYLE = /\{(ts\d+)\}/g;

const AUTO_GENERATED_NAME =
  /^(?:Frame|Rectangle|Ellipse|Line|Vector|Group|Component|Instance|Polygon|Star|Text|Image|Slice|Section|Boolean|Union|Subtract|Intersect|Exclude|Arrow)\s+\d+$/;

// Figma называет текстовые слои по их содержимому, и после правки текста имя
// остаётся устаревшим. Текст и так выводится полем text.
function isNoiseName(name: string, type: string | undefined): boolean {
  return type === 'TEXT' || AUTO_GENERATED_NAME.test(name);
}

function maybeQuote(value: string): string {
  return /[\s"=]/.test(value) ? JSON.stringify(value) : value;
}

function renderValue(key: string, value: unknown): string {
  if (typeof value === 'string') {
    return QUOTED_FIELDS.has(key) ? JSON.stringify(value) : maybeQuote(value);
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return JSON.stringify(value);
}

function orderedKeys(fields: object): string[] {
  const rest = Object.keys(fields).filter(
    (key) => !STRUCTURAL_FIELDS.has(key) && !(FIELD_ORDER as readonly string[]).includes(key)
  );
  return [...FIELD_ORDER, ...rest];
}

function usedEntries<T>(record: Record<string, T>, used: Set<string>): [string, T][] {
  return Object.entries(record).filter(([key]) => used.has(key));
}

function renderDefinition(id: string, { id: _id, ...fields }: { id: string }): string {
  return [id, ...renderFields(fields)].join(' ');
}

function renderFields(fields: object, keys: readonly string[] = Object.keys(fields)): string[] {
  const values = fields as Record<string, unknown>;
  const parts: string[] = [];
  for (const key of keys) {
    const value = values[key];
    if (value !== undefined) {
      parts.push(`${key}=${renderValue(key, value)}`);
    }
  }
  return parts;
}

export class TreeWriter {
  readonly #design: SimplifiedDesign;
  readonly #rootSize: Size | undefined;
  readonly #options: RenderOptions;
  readonly #nodeLines: string[] = [];
  readonly #styles = new Set<string>();
  readonly #elements = new Set<string>();
  readonly #components = new Set<string>();
  #truncated = false;
  #layeredPaints = false;
  #hasCrop = false;

  constructor(design: SimplifiedDesign, rootSize: Size | undefined, options: RenderOptions) {
    this.#design = design;
    this.#rootSize = rootSize;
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
    const type = node.template ? this.#design.elements[node.template]?.type : node.type;
    const parts = [`${'  '.repeat(level)}[${type ?? 'UNKNOWN'}]`];
    if (node.name !== undefined && !isNoiseName(node.name, type)) {
      parts.push(JSON.stringify(node.name));
    }
    parts.push(`#${node.id}`);
    if (level === 0 && this.#rootSize) {
      parts.push(`size=${this.#rootSize.width}x${this.#rootSize.height}`);
    }
    if (node.template !== undefined) {
      parts.push(`template=${node.template}`);
      this.#elements.add(node.template);
    }

    parts.push(...renderFields(node, orderedKeys(node)));
    this.#collectRefs(node);

    const children = node.children ?? [];
    const expand = children.length > 0 && level < this.#options.depth;
    if (children.length > 0 && !expand) {
      parts.push('children=truncated');
      this.#truncated = true;
    }
    this.#nodeLines.push(parts.join(' '));

    if (expand) {
      for (const child of children) {
        this.#writeNode(child, level + 1);
      }
    }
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
