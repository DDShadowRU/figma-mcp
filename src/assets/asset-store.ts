import { randomUUID } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ImageFormat } from '../images/image-size.ts';

const MAX_SLUG_LENGTH = 48;

export interface AssetMeta {
  fileKey: string;
  nodeId: string;
  name: string;
  format: ImageFormat;
  scale: number;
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

function assetFileName({ nodeId, name, format, scale }: AssetMeta): string {
  const id = nodeId.replaceAll(':', '-').replaceAll(';', '_');
  const suffix = format !== 'svg' && scale !== 1 ? `@${scale}x` : '';

  return `${slugify(name)}_${id}${suffix}.${format}`;
}

export class AssetStore {
  readonly #dir: string;

  constructor(dir: string) {
    this.#dir = dir;
  }

  async save(meta: AssetMeta, data: Buffer): Promise<string> {
    const dir = join(this.#dir, meta.fileKey);
    const fileName = assetFileName(meta);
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
