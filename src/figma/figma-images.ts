import type { PluginAPI } from '@figma/plugin-typings/plugin-api-standalone.js';
import { z } from 'zod';
import { detectImageFormat, type RasterFormat, type Size } from '../images/image-size.ts';
import { FigmaImageFormatError, FigmaImageNotFoundError } from './errors.ts';
import type { FigmaTabPool } from './figma-tab-pool.ts';

export const imageRefSchema = z.string().regex(/^[0-9a-f]{40}$/, 'imageRef из get_design');

interface ImageFill extends Size {
  data: Buffer;
  format: RasterFormat;
}

async function readImageInPage(
  figma: PluginAPI,
  imageRef: string
): Promise<({ data: string } & Size) | { error: 'not-found' }> {
  const image = figma.getImageByHash(imageRef);
  if (!image) {
    return { error: 'not-found' };
  }

  const [bytes, size] = await Promise.all([image.getBytesAsync(), image.getSizeAsync()]);
  return { data: figma.base64Encode(bytes), ...size };
}

export class FigmaImages {
  readonly #tabs: FigmaTabPool;

  constructor(tabs: FigmaTabPool) {
    this.#tabs = tabs;
  }

  async read(fileKey: string, imageRef: string): Promise<ImageFill> {
    const result = await this.#tabs.evaluate(fileKey, readImageInPage, imageRef);
    if ('error' in result) {
      throw new FigmaImageNotFoundError(fileKey, imageRef);
    }

    const data = Buffer.from(result.data, 'base64');
    const format = detectImageFormat(data);
    if (!format) {
      throw new FigmaImageFormatError(imageRef);
    }
    return { data, format, width: result.width, height: result.height };
  }
}
