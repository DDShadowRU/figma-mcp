import { randomUUID } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ExportFormat, RasterFormat } from '../images/image-size.ts';

const MAX_SLUG_LENGTH = 48;

export interface NodeExportMeta {
  fileKey: string;
  nodeId: string;
  name: string;
  format: ExportFormat;
  scale: number;
}

export interface ImageFillMeta {
  fileKey: string;
  imageRef: string;
  format: RasterFormat;
}

function slugify(name: string): string {
  const slug = name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/^-+|-+$/g, '');

  return slug || 'node';
}

function nodeExportFileName({ nodeId, name, format, scale }: NodeExportMeta): string {
  const id = nodeId.replaceAll(':', '-').replaceAll(';', '_');
  const suffix = format !== 'svg' && scale !== 1 ? `@${scale}x` : '';

  return `${slugify(name)}_${id}${suffix}.${format}`;
}

export class AssetStore {
  readonly #dir: string;

  constructor(dir: string) {
    this.#dir = dir;
  }

  saveNodeExport(meta: NodeExportMeta, data: Buffer): Promise<string> {
    return this.#write(meta.fileKey, nodeExportFileName(meta), data);
  }

  saveImageFill({ fileKey, imageRef, format }: ImageFillMeta, data: Buffer): Promise<string> {
    return this.#write(fileKey, `image_${imageRef}.${format}`, data);
  }

  async #write(fileKey: string, fileName: string, data: Buffer): Promise<string> {
    const dir = join(this.#dir, fileKey);
    const path = join(dir, fileName);
    const tempPath = join(dir, `.${fileName}.${randomUUID()}.tmp`);

    await mkdir(dir, { recursive: true, mode: 0o700 });
    try {
      await writeFile(tempPath, data);
      await rename(tempPath, path);
    } catch (error) {
      await rm(tempPath, { force: true });
      throw error;
    }

    return path;
  }
}
