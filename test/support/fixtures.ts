import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ExportedDesign } from '../../src/figma/figma-design-exporter.ts';
import type { ExportFormat } from '../../src/images/image-size.ts';

const FIXTURES_DIR = join(import.meta.dirname, '..', 'fixtures');

export const DESIGN_FIXTURES = ['card', 'icon', 'components', 'mixed', 'deep', 'images'] as const;
export const IMAGE_FIXTURE = 'card';
export const IMAGE_FIXTURE_FORMATS = ['jpg', 'svg'] as const satisfies readonly ExportFormat[];

export type DesignFixture = (typeof DESIGN_FIXTURES)[number];

export function designFixturePath(name: DesignFixture): string {
  return join(FIXTURES_DIR, 'design', `${name}.json`);
}

export function designGoldenPath(name: DesignFixture): string {
  return join(FIXTURES_DIR, 'design', `${name}.txt`);
}

export function imageFixturePath(format: ExportFormat): string {
  return join(FIXTURES_DIR, 'images', `${IMAGE_FIXTURE}.${format}`);
}

export async function readDesignFixture(name: DesignFixture): Promise<ExportedDesign> {
  const data = JSON.parse(await readFile(designFixturePath(name), 'utf8'));
  return { nodeId: data.document.id, data };
}

export function readImageFixture(format: ExportFormat): Promise<Buffer> {
  return readFile(imageFixturePath(format));
}
