import type { SimplifiedDesign, SimplifiedNode } from './design-document.ts';
import { orderedKeys, renderFields } from './fields.ts';

const AUTO_GENERATED_NAME =
  /^(?:Frame|Rectangle|Ellipse|Line|Vector|Group|Component|Instance|Polygon|Star|Text|Image|Slice|Section|Boolean|Union|Subtract|Intersect|Exclude|Arrow)\s+\d+$/;

// Figma называет текстовые слои по их содержимому, и после правки текста имя
// остаётся устаревшим. Текст и так выводится полем text.
function isNoiseName(name: string, type: string | undefined): boolean {
  return type === 'TEXT' || AUTO_GENERATED_NAME.test(name);
}

interface IndexedNode {
  line: string;
  signature: string;
  subtreeKey?: number;
  childrenKey?: number;
}

export class NodeIndex {
  readonly #design: SimplifiedDesign;
  readonly #nodes = new Map<SimplifiedNode, IndexedNode>();
  readonly #interned = new Map<string, number>();

  constructor(design: SimplifiedDesign) {
    this.#design = design;
  }

  line(node: SimplifiedNode): string {
    return this.#get(node).line;
  }

  childrenKey(node: SimplifiedNode): number {
    const indexed = this.#get(node);
    indexed.childrenKey ??= this.#intern(
      (node.children ?? []).map((child) => this.#subtreeKey(child)).join(',')
    );
    return indexed.childrenKey;
  }

  #subtreeKey(node: SimplifiedNode): number {
    const indexed = this.#get(node);
    indexed.subtreeKey ??= this.#intern(`${indexed.signature}|${this.childrenKey(node)}`);
    return indexed.subtreeKey;
  }

  #get(node: SimplifiedNode): IndexedNode {
    let indexed = this.#nodes.get(node);
    if (indexed === undefined) {
      const type = node.template ? this.#design.elements[node.template]?.type : node.type;
      const head = [`[${type ?? 'UNKNOWN'}]`];
      if (node.name !== undefined && !isNoiseName(node.name, type)) {
        head.push(JSON.stringify(node.name));
      }
      const tail = node.template === undefined ? [] : [`template=${node.template}`];
      tail.push(...renderFields(node, orderedKeys(node)));
      indexed = {
        line: [...head, `#${node.id}`, ...tail].join(' '),
        signature: [...head, ...tail].join(' '),
      };
      this.#nodes.set(node, indexed);
    }
    return indexed;
  }

  #intern(key: string): number {
    let id = this.#interned.get(key);
    if (id === undefined) {
      id = this.#interned.size;
      this.#interned.set(key, id);
    }
    return id;
  }
}
