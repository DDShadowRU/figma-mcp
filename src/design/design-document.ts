import { simplifyRawFigmaObject, type SimplifiedDesign } from 'figma-developer-mcp';
import { PublicError } from '../errors.ts';
import type { ExportedDesign } from '../figma/figma-nodes.ts';
import { componentPropertiesExtractor } from './component-properties.ts';
import { ContentColors } from './content-colors.ts';
import { rootLayoutExtractor } from './root-layout.ts';
import { StyleRegistry } from './style-registry.ts';
import { createTextExtractor } from './text-extractor.ts';
import { NodeIndex } from './node-index.ts';
import { TreeWriter, type RenderOptions } from './tree-writer.ts';
import { createVisualsExtractor } from './visuals-extractor.ts';

export type { SimplifiedDesign };
export type SimplifiedNode = SimplifiedDesign['nodes'][number];
export type ElementBody = SimplifiedDesign['elements'][string];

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
  readonly #index: NodeIndex;

  private constructor(nodeId: string, design: SimplifiedDesign) {
    this.#nodeId = nodeId;
    this.#design = design;
    this.#index = new NodeIndex(design);
  }

  static async fromExport({ nodeId, data }: ExportedDesign): Promise<DesignDocument> {
    const entry = data as RawDesign['nodes'][string];
    // JSON_REST_V1 отдаёт одну запись из nodes ответа REST API, а из остального
    // ответа библиотека читает только name, который мы не выводим.
    const raw = { name: '', nodes: { [nodeId]: entry } } as RawDesign;
    const styles = new StyleRegistry();
    const contentColors = new ContentColors();
    const extractors = [
      rootLayoutExtractor,
      createTextExtractor(styles),
      createVisualsExtractor(styles),
      componentPropertiesExtractor,
      styles.extractor,
      contentColors.extractor,
    ];
    const design = await simplifyRawFigmaObject(raw, extractors, {
      afterChildren: contentColors.afterChildren,
    });
    contentColors.restoreNamedStyles(design);
    return new DesignDocument(nodeId, design);
  }

  #render(options: RenderOptions): string {
    return new TreeWriter(this.#design, this.#index, options).write();
  }

  renderWithin(maxChars: number, depth?: number): string {
    const target = Math.min(depth ?? Infinity, treeDepth(this.#design.nodes));

    let text = this.#render({ depth: target });
    if (text.length <= maxChars) {
      return text;
    }
    for (let current = target; current >= 0; current--) {
      text = this.#render({
        depth: current,
        reducedFrom: current < target ? target : undefined,
        collapseRepeats: true,
      });
      if (text.length <= maxChars) {
        return text;
      }
    }

    throw new DesignTooLargeError(this.#nodeId, text.length, maxChars);
  }
}
