import {
  allExtractors,
  collapseSvgContainers,
  simplifyRawFigmaObject,
  type SimplifiedDesign,
} from 'figma-developer-mcp';
import type { ExportedDesign } from '../figma/figma-design-exporter.ts';
import { TreeWriter, type RenderOptions } from './tree-writer.ts';

export type { SimplifiedDesign };
export type SimplifiedNode = SimplifiedDesign['nodes'][number];
export type ElementBody = SimplifiedDesign['elements'][string];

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
  readonly maxDepth: number;

  private constructor(design: SimplifiedDesign) {
    this.#design = design;
    this.maxDepth = treeDepth(design.nodes);
  }

  static async fromExport({ nodeId, data }: ExportedDesign): Promise<DesignDocument> {
    // JSON_REST_V1 отдаёт одну запись из nodes ответа REST API, а из остального
    // ответа библиотека читает только name, который мы не выводим.
    const raw = { name: '', nodes: { [nodeId]: data } } as RawDesign;
    const design = await simplifyRawFigmaObject(raw, allExtractors, {
      afterChildren: collapseSvgContainers,
    });
    return new DesignDocument(design);
  }

  render(options: RenderOptions): string {
    return new TreeWriter(this.#design, options).write();
  }
}
