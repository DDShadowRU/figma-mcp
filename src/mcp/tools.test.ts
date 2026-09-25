import { readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { describe, expect, test } from 'vitest';
import {
  FigmaDesignUnavailableError,
  FigmaImageFormatError,
  FigmaImageNotFoundError,
  FigmaNodeExportError,
  FigmaNodeNotFoundError,
  FigmaNodeNotRenderableError,
} from '../figma/errors.ts';
import { fileUrl } from '../figma/identifiers.ts';
import {
  fakeFigma,
  fakeFigmaWithImages,
  frame,
  page,
  type FakeFigma,
} from '../../test/support/fake-figma.ts';
import { connectClient } from '../../test/support/mcp-harness.ts';
import { INTERNAL_ERROR } from './tool-handler.ts';

const FILE_KEY = 'TestFileKey0';

const SHADOW_SVG = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
<g filter="url(#shadow)"><rect x="2" y="2" width="20" height="20" fill="#fff"/></g>
<defs><filter id="shadow"><feGaussianBlur stdDeviation="2"/></filter></defs>
</svg>`;

async function call(client: Client, name: string, args: Record<string, unknown>) {
  return (await client.callTool({
    name,
    arguments: { fileKey: FILE_KEY, ...args },
  })) as CallToolResult;
}

function textOf(result: CallToolResult): string {
  return result.content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('\n');
}

describe('валидация входа', () => {
  test.each(['1:2:3', 'https://figma.com/design/x?node-id=1-2'])(
    'nodeId %s отклоняется',
    async (nodeId) => {
      const { client } = await connectClient(fakeFigma());
      const result = await call(client, 'get_screenshot', { nodeId });

      expect(result.isError).toBe(true);
    }
  );

  test('ссылка вместо fileKey отклоняется', async () => {
    const { client } = await connectClient(fakeFigma());

    const result = await call(client, 'get_screenshot', {
      fileKey: fileUrl(FILE_KEY),
      nodeId: '1:2',
    });

    expect(result.isError).toBe(true);
  });
});

describe('get_screenshot', () => {
  const screenshot = async (figma: FakeFigma, args: Record<string, unknown>) => {
    const { client } = await connectClient(figma);
    return call(client, 'get_screenshot', args);
  };

  test.each([
    { case: 'маленькая нода увеличивается до 4x', width: 100, height: 50, scale: 4 },
    { case: 'большая нода уменьшается до ~1568px', width: 10000, height: 500, scale: 0.15 },
  ])('автомасштаб: $case', async ({ width, height, scale }) => {
    const figma = fakeFigma(
      page({ id: '0:1' }, [frame({ id: '1:2', bounds: { x: 0, y: 0, width, height } })])
    );
    const result = await screenshot(figma, { nodeId: '1:2' });

    expect(result.structuredContent).toEqual({
      node: { id: '1:2', name: '1:2', width, height },
      image: { width: Math.round(width * scale), height: Math.round(height * scale), scale },
    });
  });

  test('явный scale ограничивается 4096px по длинной стороне', async () => {
    const figma = fakeFigma(
      page({ id: '0:1' }, [frame({ id: '1:2', bounds: { x: 0, y: 0, width: 2000, height: 100 } })])
    );
    const result = await screenshot(figma, { nodeId: '1:2', scale: 4 });

    expect(result.structuredContent).toMatchObject({ image: { width: 4080, scale: 2.04 } });
  });

  test('отдаёт PNG картинкой и id в формате 1-2 нормализуется', async () => {
    const figma = fakeFigma(page({ id: '0:1' }, [frame({ id: '1:2', name: 'Card' })]));
    const result = await screenshot(figma, { nodeId: '1-2' });

    expect(result.isError).toBeUndefined();
    expect(result.content[0]).toMatchObject({ type: 'image', mimeType: 'image/png' });
    expect(result.structuredContent).toMatchObject({ node: { id: '1:2', name: 'Card' } });
  });

  test.each([
    { case: 'читаются через Plugin API', unreadableChildren: false },
    { case: 'не читаются через Plugin API', unreadableChildren: true },
  ])('размер страницы считается по видимым детям, дети $case', async ({ unreadableChildren }) => {
    const figma = fakeFigma(
      page({ id: '0:1', name: 'Page', unreadableChildren }, [
        frame({ id: '1:2', bounds: { x: 0, y: 0, width: 100, height: 100 } }),
        frame({ id: '1:3', type: 'SECTION', bounds: { x: 200, y: 300, width: 100, height: 100 } }),
        frame({ id: '1:4', visible: false, bounds: { x: 0, y: 0, width: 5000, height: 5000 } }),
      ])
    );
    const result = await screenshot(figma, { nodeId: '0:1', scale: 1 });

    expect(result.structuredContent).toEqual({
      node: { id: '0:1', name: 'Page', width: 300, height: 400 },
      image: { width: 300, height: 400, scale: 1 },
    });
  });

  test.each([
    {
      case: 'нода внутри скрытого слоя',
      nodeId: '1:3',
      error: new FigmaNodeNotRenderableError('1:3', 'hidden'),
    },
    {
      case: 'всё содержимое фрейма скрыто',
      nodeId: '1:4',
      error: new FigmaNodeNotRenderableError('1:4', 'empty'),
    },
    {
      case: 'страница без видимых слоёв',
      nodeId: '0:2',
      error: new FigmaNodeNotRenderableError('0:2', 'empty'),
    },
    {
      case: 'документ',
      nodeId: '0:0',
      error: new FigmaNodeNotRenderableError('0:0', 'not-exportable'),
    },
    {
      case: 'несуществующая нода',
      nodeId: '9:9',
      error: new FigmaNodeNotFoundError(FILE_KEY, '9:9'),
    },
  ])('ошибка: $case', async ({ nodeId, error }) => {
    const figma = fakeFigma(
      page({ id: '0:1' }, [
        frame({ id: '1:2', visible: false }, [frame({ id: '1:3' })]),
        frame({ id: '1:4', renderBounds: null }),
      ]),
      page({ id: '0:2' }, [frame({ id: '2:1', visible: false })])
    );
    const result = await screenshot(figma, { nodeId });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(error.message);
  });
});

describe('download_asset', () => {
  const figma = () =>
    fakeFigma(
      page({ id: '0:1' }, [
        frame({
          id: '1:2',
          name: 'Кнопка / Primary',
          bounds: { x: 0, y: 0, width: 120, height: 40 },
        }),
        frame({ id: 'I1:5;3:4', name: 'Icon' }),
        frame({
          id: '1:3',
          exportAsync: () => Promise.reject(new Error('render failed')),
        }),
        frame({
          id: '1:4',
          name: 'Card',
          exportAsync: async () => new TextEncoder().encode(SHADOW_SVG),
        }),
      ])
    );

  test('сохраняет файл и возвращает его размеры', async () => {
    const { client } = await connectClient(figma());
    const result = await call(client, 'download_asset', {
      nodes: ['1:2'],
      format: 'png',
      scale: 2,
    });

    const { assets, failed } = result.structuredContent as {
      assets: { nodeId: string; path: string; width: number; height: number; bytes: number }[];
      failed: unknown[];
    };
    expect(failed).toEqual([]);
    expect(assets).toEqual([
      { nodeId: '1:2', path: expect.any(String), width: 240, height: 80, bytes: 24 },
    ]);
    expect((await stat(assets[0]!.path)).size).toBe(24);
  });

  test.each([
    { format: 'png', scale: 2, nodeId: '1:2', file: 'кнопка-primary_1-2@2x.png' },
    { format: 'svg', scale: 2, nodeId: '1:2', file: 'кнопка-primary_1-2.svg' },
    { format: 'png', scale: 1, nodeId: 'I1:5;3:4', file: 'icon_I1-5_3-4.png' },
    { format: 'drawable', scale: 2, nodeId: '1:2', file: 'primary_1_2.xml' },
    { format: 'drawable', scale: 1, nodeId: 'I1:5;3:4', file: 'icon_i1_5_3_4.xml' },
  ])('имя файла для $format x$scale: $file', async ({ format, scale, nodeId, file }) => {
    const { client, assetsDir } = await connectClient(figma());
    const result = await call(client, 'download_asset', { nodes: [nodeId], format, scale });
    const path = (result.structuredContent as { assets: { path: string }[] }).assets[0]?.path;

    expect(path).toBe(join(assetsDir, FILE_KEY, file));
  });

  test('drawable сохраняется с предупреждениями о потерях', async () => {
    const { client } = await connectClient(figma());
    const result = await call(client, 'download_asset', { nodes: ['1:4'], format: 'drawable' });

    const { assets, failed } = result.structuredContent as {
      assets: { path: string; width: number; height: number; warnings?: string[] }[];
      failed: unknown[];
    };
    expect(failed).toEqual([]);
    expect(assets[0]).toMatchObject({ width: 24, height: 24, warnings: [expect.any(String)] });
    expect(await readFile(assets[0]!.path, 'utf8')).toContain('<vector');
  });

  test('одинаковые id в разной записи экспортируются один раз', async () => {
    const { client } = await connectClient(figma());
    const result = await call(client, 'download_asset', { nodes: ['1:2', '1-2'], format: 'png' });

    expect(result.structuredContent).toMatchObject({ assets: [{ nodeId: '1:2' }], failed: [] });
  });

  test('частичный успех: упавшие ноды попадают в failed', async () => {
    const { client } = await connectClient(figma());
    const result = await call(client, 'download_asset', {
      nodes: ['1:2', '9:9', '1:3'],
      format: 'png',
    });

    expect(result.isError).toBeUndefined();
    expect(result.structuredContent).toMatchObject({
      assets: [{ nodeId: '1:2' }],
      failed: [
        { nodeId: '9:9', error: new FigmaNodeNotFoundError(FILE_KEY, '9:9').message },
        { nodeId: '1:3', error: new FigmaNodeExportError('1:3').message },
      ],
    });
  });

  test('если не сохранилось ничего, возвращается ошибка со всеми причинами', async () => {
    const { client } = await connectClient(figma());
    const result = await call(client, 'download_asset', { nodes: ['9:9', '1:3'], format: 'png' });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(
      [
        new FigmaNodeNotFoundError(FILE_KEY, '9:9').message,
        new FigmaNodeExportError('1:3').message,
      ].join('\n')
    );
  });

  test('сбой файловой системы не раскрывает детали агенту', async () => {
    const { client, assetsDir } = await connectClient(figma());
    await writeFile(join(assetsDir, FILE_KEY), 'not a directory');

    const result = await call(client, 'download_asset', { nodes: ['1:2'], format: 'png' });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(INTERNAL_ERROR);
  });
});

describe('download_image_fill', () => {
  const GIF_REF = 'a'.repeat(40);
  const BMP_REF = 'b'.repeat(40);
  const MISSING_REF = 'c'.repeat(40);
  const gif = Buffer.from('GIF89a\x01\x00\x01\x00', 'latin1');
  const figma = () =>
    fakeFigmaWithImages({
      [GIF_REF]: { bytes: gif, width: 640, height: 480 },
      [BMP_REF]: { bytes: Buffer.from('BM\x00\x00', 'latin1'), width: 1, height: 1 },
    });

  test('сохраняет оригинал с форматом по сигнатуре, остальные попадают в failed', async () => {
    const { client, assetsDir } = await connectClient(figma());
    const result = await call(client, 'download_image_fill', {
      imageRefs: [GIF_REF, MISSING_REF, BMP_REF],
    });

    expect(result.isError).toBeUndefined();
    expect(result.structuredContent).toEqual({
      assets: [
        {
          imageRef: GIF_REF,
          path: join(assetsDir, FILE_KEY, `image_${GIF_REF}.gif`),
          format: 'gif',
          width: 640,
          height: 480,
          bytes: gif.length,
        },
      ],
      failed: [
        {
          imageRef: MISSING_REF,
          error: new FigmaImageNotFoundError(FILE_KEY, MISSING_REF).message,
        },
        { imageRef: BMP_REF, error: new FigmaImageFormatError(BMP_REF).message },
      ],
    });
    expect((await stat(join(assetsDir, FILE_KEY, `image_${GIF_REF}.gif`))).size).toBe(gif.length);
  });
});

describe('get_design', () => {
  const json = {
    document: {
      id: '1:2',
      name: 'Card',
      type: 'FRAME',
      visible: true,
      absoluteBoundingBox: { x: 0, y: 0, width: 320, height: 200 },
      children: [],
    },
    components: {},
    componentSets: {},
    styles: {},
    schemaVersion: 0,
  };
  const figma = () =>
    fakeFigma(
      page({ id: '0:1' }, [
        frame({ id: '1:2', name: 'Card', json }),
        frame({ id: '1:3', visible: false, json }),
      ])
    );

  test('возвращает текстовое дерево, id в формате 1-2 нормализуется', async () => {
    const { client } = await connectClient(figma());
    const result = await call(client, 'get_design', { nodeId: '1-2' });

    expect(result.isError).toBeUndefined();
    expect(textOf(result)).toContain('"Card" #1:2');
  });

  test.each([
    {
      case: 'скрытая нода',
      nodeId: '1:3',
      error: new FigmaDesignUnavailableError('1:3', 'hidden'),
    },
    {
      case: 'документ',
      nodeId: '0:0',
      error: new FigmaDesignUnavailableError('0:0', 'not-exportable'),
    },
    {
      case: 'несуществующая нода',
      nodeId: '9:9',
      error: new FigmaNodeNotFoundError(FILE_KEY, '9:9'),
    },
  ])('ошибка: $case', async ({ nodeId, error }) => {
    const { client } = await connectClient(figma());
    const result = await call(client, 'get_design', { nodeId });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(error.message);
  });
});
