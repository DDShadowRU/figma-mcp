import { randomUUID } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { AssetFormat, RasterFormat } from './image-format.ts';

const MAX_SLUG_LENGTH = 48;

export interface NodeExportMeta {
  fileKey: string;
  nodeId: string;
  name: string;
  format: AssetFormat;
  scale: number;
}

export interface ImageFillMeta {
  fileKey: string;
  imageRef: string;
  format: RasterFormat;
}

interface SlugRules {
  form: 'NFKC' | 'NFKD';
  disallowed: RegExp;
  separator: string;
}

const FILE_SLUG: SlugRules = { form: 'NFKC', disallowed: /[^\p{L}\p{N}]+/gu, separator: '-' };

// Имена ресурсов Android допускают только [a-z0-9_] и должны начинаться с буквы
const RESOURCE_SLUG: SlugRules = { form: 'NFKD', disallowed: /[^a-z0-9]+/g, separator: '_' };

function slugify(name: string, { form, disallowed, separator }: SlugRules): string {
  const slug = name
    .normalize(form)
    .toLowerCase()
    .replace(disallowed, separator)
    .slice(0, MAX_SLUG_LENGTH)
    .replace(new RegExp(`^${separator}+|${separator}+$`, 'g'), '');

  return slug || 'node';
}

function drawableFileName({ nodeId, name }: NodeExportMeta): string {
  const slug = slugify(name, RESOURCE_SLUG);
  const base = /^[a-z]/.test(slug) ? slug : `node_${slug}`;
  const id = nodeId.toLowerCase().replace(/[:;]/g, '_');

  return `${base}_${id}.xml`;
}

function nodeExportFileName(meta: NodeExportMeta): string {
  const { nodeId, name, format, scale } = meta;
  if (format === 'drawable') {
    return drawableFileName(meta);
  }

  const id = nodeId.replaceAll(':', '-').replaceAll(';', '_');
  const suffix = format !== 'svg' && scale !== 1 ? `@${scale}x` : '';

  return `${slugify(name, FILE_SLUG)}_${id}${suffix}.${format}`;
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
