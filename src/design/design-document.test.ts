import { describe, expect, test } from 'vitest';
import {
  DESIGN_FIXTURES,
  designGoldenPath,
  readDesignFixture,
} from '../../test/support/fixtures.ts';
import { DesignDocument, DesignTooLargeError } from './design-document.ts';

describe('golden', () => {
  test.each(DESIGN_FIXTURES)('%s', async (name) => {
    const document = await DesignDocument.fromExport(await readDesignFixture(name));

    await expect(document.renderWithin(Infinity)).toMatchFileSnapshot(designGoldenPath(name));
  });
});

describe('заливки, которых нет в фикстурах', () => {
  const imageRef = 'a'.repeat(40);
  const rectangle = (id: string, fills: unknown[]) => ({
    id,
    name: id,
    type: 'RECTANGLE',
    visible: true,
    absoluteBoundingBox: { x: 0, y: 0, width: 10, height: 10 },
    fills,
  });
  const gradient = {
    type: 'GRADIENT_LINEAR',
    blendMode: 'MULTIPLY',
    gradientHandlePositions: [
      { x: 0, y: 0.5 },
      { x: 1, y: 0.5 },
      { x: 0, y: 1 },
    ],
    gradientStops: [
      { position: 0, color: { r: 0, g: 0, b: 0, a: 1 } },
      { position: 1, color: { r: 1, g: 1, b: 1, a: 1 } },
    ],
  };

  test('незнакомый тип, градиент с blend, кроп с поворотом и PATTERN', async () => {
    const document = await DesignDocument.fromExport({
      nodeId: '1:1',
      data: {
        document: {
          id: '1:1',
          name: 'root',
          type: 'FRAME',
          visible: true,
          absoluteBoundingBox: { x: 0, y: 0, width: 100, height: 100 },
          children: [
            rectangle('1:2', [
              gradient,
              { type: 'VIDEO', videoRef: 'v' },
              {
                type: 'IMAGE',
                imageRef,
                scaleMode: 'STRETCH',
                imageTransform: [
                  [0, 1, 0],
                  [-1, 0, 1],
                ],
              },
            ]),
            rectangle('1:3', [{ type: 'PATTERN', sourceNodeId: '5:6', opacity: 0.5 }]),
          ],
        },
        components: {},
        componentSets: {},
        styles: {},
        schemaVersion: 0,
      },
    });
    const text = document.renderWithin(Infinity, 1);

    expect(text).toContain(
      `fills=[{"type":"IMAGE","imageRef":"${imageRef}","fit":"crop","transform":[[0,1,0],[-1,0,1]]},` +
        `{"type":"VIDEO"},` +
        `{"type":"GRADIENT_LINEAR","gradient":"linear-gradient(90deg, rgba(0, 0, 0, 1) 0%, rgba(255, 255, 255, 1) 100%)","blendMode":"MULTIPLY"}]`
    );
    expect(text).toContain('fills=[{"type":"PATTERN","sourceNodeId":"5:6","opacity":0.5}]');
  });
});

describe('renderWithin', () => {
  const MAX_DEPTH = 3;

  let nextId = 0;

  function frameJson(level: number): Record<string, unknown> {
    const id = `1:${nextId++}`;
    const children = level < MAX_DEPTH ? [1, 2, 3].map(() => frameJson(level + 1)) : [];
    return {
      id,
      name: `Level ${level} ${id}`,
      type: 'FRAME',
      visible: true,
      absoluteBoundingBox: { x: 0, y: 0, width: 100, height: 100 },
      children,
    };
  }

  const data = {
    document: frameJson(0),
    components: {},
    componentSets: {},
    styles: {},
    schemaVersion: 0,
  };

  async function render(maxChars = Infinity, depth?: number) {
    const document = await DesignDocument.fromExport({ nodeId: '1:0', data });
    return document.renderWithin(maxChars, depth);
  }

  test('без ограничений выводит всё дерево без заголовка глубины', async () => {
    const text = await render();

    expect(text).not.toContain('DEPTH');
    expect(text).toContain(`Level ${MAX_DEPTH}`);
  });

  test('явная глубина обрезает дерево', async () => {
    const text = await render(Infinity, 1);

    expect(text).toMatch(/^DEPTH: 1\n/);
    expect(text).not.toContain('уменьшена');
    expect(text).not.toContain('Level 2');
    expect(text).toContain('children=truncated');
  });

  test('уменьшает глубину, пока ответ не влезет в лимит', async () => {
    const full = await render();
    const maxChars = full.length - 1;

    const text = await render(maxChars);

    expect(text.length).toBeLessThanOrEqual(maxChars);
    expect(text).toMatch(new RegExp(`^DEPTH: \\d, уменьшена с ${MAX_DEPTH} `));
  });

  test('если не влезает даже корень, бросает DesignTooLargeError', async () => {
    await expect(render(10)).rejects.toBeInstanceOf(DesignTooLargeError);
  });
});
