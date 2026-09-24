import type { FigmaDesignExporter } from '../figma/figma-design-exporter.ts';
import { DesignDocument } from './design-document.ts';
import { DesignTooLargeError } from './errors.ts';

export interface DesignServiceOptions {
  exporter: Pick<FigmaDesignExporter, 'export'>;
  maxChars: number;
}

export class DesignService {
  readonly #exporter: Pick<FigmaDesignExporter, 'export'>;
  readonly #maxChars: number;

  constructor({ exporter, maxChars }: DesignServiceOptions) {
    this.#exporter = exporter;
    this.#maxChars = maxChars;
  }

  async get(fileKey: string, nodeId: string, depth?: number): Promise<string> {
    const exported = await this.#exporter.export(fileKey, nodeId);
    const document = await DesignDocument.fromExport(exported);
    const target = Math.min(depth ?? Infinity, document.maxDepth);

    let text = '';
    for (let current = target; current >= 0; current--) {
      text = document.render({
        depth: current,
        reducedFrom: current < target ? target : undefined,
      });
      if (text.length <= this.#maxChars) {
        return text;
      }
    }

    throw new DesignTooLargeError(exported.nodeId, text.length, this.#maxChars);
  }
}
