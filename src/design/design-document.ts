import {
  allExtractors,
  collapseSvgContainers,
  simplifyRawFigmaObject,
  visualsExtractor,
  type SimplifiedDesign,
} from 'figma-developer-mcp';
import type { ExportedDesign } from '../figma/figma-design-exporter.ts';
import { roundSize, type Size } from '../images/image-size.ts';
import { visualsWithPaintsExtractor } from './paints-extractor.ts';
import { TreeWriter, type RenderOptions } from './tree-writer.ts';

export type { SimplifiedDesign };
export type SimplifiedNode = SimplifiedDesign['nodes'][number];
export type ElementBody = SimplifiedDesign['elements'][string];

const EXTRACTORS = allExtractors.map((extractor) =>
  extractor === visualsExtractor ? visualsWithPaintsExtractor : extractor
);

type RawDesign = Extract<Parameters<typeof simplifyRawFigmaObject>[0], { nodes: unknown }>;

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
  readonly #design: SimplifiedDesign;
  readonly #rootSize: Size | undefined;
  readonly maxDepth: number;

  private constructor(design: SimplifiedDesign, rootSize: Size | undefined) {
    this.#design = design;
    this.#rootSize = rootSize;
    this.maxDepth = treeDepth(design.nodes);
  }

  static async fromExport({ nodeId, data }: ExportedDesign): Promise<DesignDocument> {
    const entry = data as RawDesign['nodes'][string];
    // JSON_REST_V1 отдаёт одну запись из nodes ответа REST API, а из остального
    // ответа библиотека читает только name, который мы не выводим.
    const raw = { name: '', nodes: { [nodeId]: entry } } as RawDesign;
    const design = await simplifyRawFigmaObject(raw, EXTRACTORS, {
      afterChildren: collapseSvgContainers,
    });
    return new DesignDocument(design, DesignDocument.#boundingSize(entry.document));
  }

  // Библиотека не выводит размер корневой ноды, а агенту нужна, например, ширина экрана.
  static #boundingSize(node: RawDesign['nodes'][string]['document']): Size | undefined {
    const box = 'absoluteBoundingBox' in node ? node.absoluteBoundingBox : null;
    return box ? roundSize(box) : undefined;
  }

  render(options: RenderOptions): string {
    return new TreeWriter(this.#design, this.#rootSize, options).write();
  }
}
