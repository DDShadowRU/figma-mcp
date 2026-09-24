import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { HOST, PORT } from '../src/config.ts';
import { fileKeySchema } from '../src/figma/identifiers.ts';
import {
  DESIGN_FIXTURES,
  IMAGE_FIXTURE,
  IMAGE_FIXTURE_FORMATS,
  designFixturePath,
  imageFixturePath,
} from '../test/support/fixtures.ts';

const PAGE_NAME = 'Fixtures';

interface Recorded {
  design: Record<string, unknown>;
  images: Record<string, string>;
}

function recordCode(): string {
  return `
    const page = figma.root.children.find((node) => node.name === ${JSON.stringify(PAGE_NAME)});
    if (!page) throw new Error('page ${PAGE_NAME} not found');
    await page.loadAsync();
    const frameByName = (name) => {
      const frame = page.children.find((node) => node.name === name);
      if (!frame) throw new Error('frame ' + name + ' not found');
      return frame;
    };
    const design = {};
    for (const name of ${JSON.stringify(DESIGN_FIXTURES)}) {
      design[name] = await frameByName(name).exportAsync({ format: 'JSON_REST_V1' });
    }
    const images = {};
    const imageFrame = frameByName(${JSON.stringify(IMAGE_FIXTURE)});
    for (const format of ${JSON.stringify(IMAGE_FIXTURE_FORMATS)}) {
      const bytes = await imageFrame.exportAsync({ format: format.toUpperCase() });
      images[format] = figma.base64Encode(bytes);
    }
    return { design, images };
  `;
}

async function main(): Promise<void> {
  const fileKey = fileKeySchema.parse(process.argv[2]);
  const response = await fetch(`http://${HOST}:${PORT}/api/tabs/${fileKey}/eval`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code: recordCode() }),
  });
  const body = (await response.json()) as { result?: Recorded; message?: string };
  if (!response.ok || !body.result) {
    throw new Error(`eval failed (${response.status}): ${body.message ?? 'empty result'}`);
  }

  const { design, images } = body.result;
  const files = [
    ...DESIGN_FIXTURES.map((name) => ({
      path: designFixturePath(name),
      data: JSON.stringify(design[name], null, 2) + '\n',
    })),
    ...IMAGE_FIXTURE_FORMATS.map((format) => ({
      path: imageFixturePath(format),
      data: Buffer.from(images[format] ?? '', 'base64'),
    })),
  ];
  await Promise.all(files.map(({ path }) => mkdir(dirname(path), { recursive: true })));
  await Promise.all(files.map(({ path, data }) => writeFile(path, data)));
  console.log(`recorded ${files.length} fixtures`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
