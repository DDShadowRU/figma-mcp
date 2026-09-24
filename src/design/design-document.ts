import {
  allExtractors,
  simplifyRawFigmaObject,
  visualsExtractor,
  type SimplifiedDesign,
} from 'figma-developer-mcp';
import { PublicError } from '../errors.ts';
import type { ExportedDesign } from '../figma/figma-nodes.ts';
import { roundSize, type Size } from '../geometry.ts';
import { ContentColors } from './content-colors.ts';
import { visualsWithPaintsExtractor } from './paints-extractor.ts';
import { TreeWriter, type RenderOptions } from './tree-writer.ts';

export type { SimplifiedDesign };
export type SimplifiedNode = SimplifiedDesign['nodes'][number];
export type ElementBody = SimplifiedDesign['elements'][string];

const EXTRACTORS = allExtractors.map((extractor) =>
  extractor === visualsExtractor ? visualsWithPaintsExtractor : extractor
);

type RawDesign = Extract<Parameters<typeof simplifyRawFigmaObject>[0], { nodes: unknown }>;

export class DesignTooLargeError extends PublicError {
  override name = 'DesignTooLargeError';

  constructor(nodeId: string, chars: number, maxChars: number) {
    super(
      `Структура ноды ${nodeId} не помещается в ответ даже без дочерних слоёв ` +
        `(${chars} символов при лимите ${maxChars}).`
    );
  }
}

function treeDepth(nodes: SimplifiedNode[]): number {
  let depth = 0;
  for (const node of nodes) {
    if (node.children?.length) {
      depth = Math.max(depth, 1 + treeDepth(node.children));
    }
  }
  return depth;
}

export class DesignDocument {
  readonly #nodeId: string;
  readonly #design: SimplifiedDesign;
  readonly #rootSize: Size | undefined;

  private constructor(nodeId: string, design: SimplifiedDesign, rootSize: Size | undefined) {
    this.#nodeId = nodeId;
    this.#design = design;
    this.#rootSize = rootSize;
  }

  static async fromExport({ nodeId, data }: ExportedDesign): Promise<DesignDocument> {
    const entry = data as RawDesign['nodes'][string];
    // JSON_REST_V1 отдаёт одну запись из nodes ответа REST API, а из остального
    // ответа библиотека читает только name, который мы не выводим.
    const raw = { name: '', nodes: { [nodeId]: entry } } as RawDesign;
    const contentColors = new ContentColors();
    const design = await simplifyRawFigmaObject(raw, [...EXTRACTORS, contentColors.extractor], {
      afterChildren: contentColors.afterChildren,
    });
    contentColors.restoreNamedStyles(design);
    return new DesignDocument(nodeId, design, DesignDocument.#boundingSize(entry.document));
  }

  // Библиотека не выводит размер корневой ноды, а агенту нужна, например, ширина экрана.
  static #boundingSize(node: RawDesign['nodes'][string]['document']): Size | undefined {
    const box = 'absoluteBoundingBox' in node ? node.absoluteBoundingBox : null;
    return box ? roundSize(box) : undefined;
  }

  #render(options: RenderOptions): string {
    return new TreeWriter(this.#design, this.#rootSize, options).write();
  }

  renderWithin(maxChars: number, depth?: number): string {
    const target = Math.min(depth ?? Infinity, treeDepth(this.#design.nodes));

    let text = '';
    for (let current = target; current >= 0; current--) {
      text = this.#render({
        depth: current,
        reducedFrom: current < target ? target : undefined,
      });
      if (text.length <= maxChars) {
        return text;
      }
    }

    throw new DesignTooLargeError(this.#nodeId, text.length, maxChars);
  }
}
