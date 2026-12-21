import { describe, expect, test } from 'vitest';
import {
  DESIGN_FIXTURES,
  designGoldenPath,
  readDesignFixture,
} from '../../test/support/fixtures.ts';
import { DesignDocument, DesignTooLargeError } from './design-document.ts';

const root = (children: unknown[], styles: Record<string, unknown> = {}) =>
  DesignDocument.fromExport({
    nodeId: '1:1',
    data: {
      document: {
        id: '1:1',
        name: 'root',
        type: 'FRAME',
        visible: true,
        absoluteBoundingBox: { x: 0, y: 0, width: 1000, height: 1000 },
        children,
      },
      components: {},
      componentSets: {},
      styles,
      schemaVersion: 0,
    },
  });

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

test('схлопнутая иконка сохраняет видимые цвета векторов в contentColors', async () => {
  const vector = (id: string, color: { r: number; g: number; b: number }, extra: object) => ({
    id,
    name: id,
    type: 'VECTOR',
    visible: true,
    absoluteBoundingBox: { x: 0, y: 0, width: 24, height: 24 },
    fills: [{ type: 'SOLID', color: { ...color, a: 1 } }],
    ...extra,
  });
  const document = await DesignDocument.fromExport({
    nodeId: '1:1',
    data: {
      document: {
        id: '1:1',
        name: 'close',
        type: 'FRAME',
        visible: true,
        absoluteBoundingBox: { x: 0, y: 0, width: 24, height: 24 },
        children: [
          vector('1:2', { r: 1, g: 0, b: 0 }, { styles: { fill: 'S:1' } }),
          vector('1:3', { r: 0, g: 0, b: 1 }, { opacity: 0 }),
          {
            ...vector('1:4', { r: 0, g: 1, b: 0 }, {}),
            type: 'BOOLEAN_OPERATION',
            children: [vector('1:5', { r: 0, g: 0, b: 0 }, {})],
          },
        ],
      },
      components: {},
      componentSets: {},
      styles: { 'S:1': { key: 'k', name: 'Brand/Primary', styleType: 'FILL', description: '' } },
      schemaVersion: 0,
    },
  });
  const text = document.renderWithin(Infinity);

  expect(text).toContain('Brand/Primary=["#FF0000"]');
  expect(text).toContain('contentColors=["Brand/Primary","#00FF00"]');
});

describe('варианты именованного стиля', () => {
  test('один градиентный стиль на нодах разных пропорций', async () => {
    const gradient = {
      type: 'GRADIENT_LINEAR',
      gradientHandlePositions: [
        { x: 0, y: 0 },
        { x: 1, y: 1 },
        { x: 1, y: -1 },
      ],
      gradientStops: [
        { position: 0, color: { r: 0, g: 0, b: 0, a: 1 } },
        { position: 1, color: { r: 1, g: 1, b: 1, a: 1 } },
      ],
    };
    const frame = (id: string, width: number, height: number) => ({
      id,
      name: id,
      type: 'FRAME',
      visible: true,
      absoluteBoundingBox: { x: 0, y: 0, width, height },
      fills: [gradient],
      styles: { fill: 'S:1' },
    });
    const document = await root([frame('1:2', 100, 100), frame('1:3', 891, 91)], {
      'S:1': { key: 'k', name: 'Brand/Gradient', styleType: 'FILL', description: '' },
    });
    const text = document.renderWithin(Infinity);

    expect(text).toMatch(
      /^Brand\/Gradient=\[\{"type":"GRADIENT_LINEAR","gradient":"linear-gradient\(135deg/m
    );
    expect(text).toMatch(
      /^"Brand\/Gradient \(2\)"=\[\{"type":"GRADIENT_LINEAR","gradient":"linear-gradient\(174.2deg/m
    );
    expect(text).toMatch(/#1:2 .* fills=Brand\/Gradient\n/);
    expect(text).toMatch(/#1:3 .* fills="Brand\/Gradient \(2\)"\n/);
  });

  test('Auto у одной ноды не меняет стиль остальных', async () => {
    const text = (id: string, style: Record<string, unknown>) => ({
      id,
      name: id,
      type: 'TEXT',
      visible: true,
      absoluteBoundingBox: { x: 0, y: 0, width: 100, height: 20 },
      characters: id,
      style: { fontFamily: 'Inter', fontWeight: 400, fontSize: 14, ...style },
      styles: { text: 'S:2' },
    });
    const document = await root(
      [
        text('1:2', { lineHeightUnit: 'PIXELS', lineHeightPx: 20 }),
        text('1:3', { lineHeightUnit: 'INTRINSIC_%' }),
      ],
      { 'S:2': { key: 'k', name: 'Body', styleType: 'TEXT', description: '' } }
    );
    const output = document.renderWithin(Infinity);

    expect(output).toMatch(/^Body=.*"lineHeight":"20px"/m);
    expect(output).toMatch(/^"Body \(2\)"=.*"lineHeight":"normal"/m);
    expect(output).toMatch(/#1:2 .*textStyle=Body /);
    expect(output).toMatch(/#1:3 .*textStyle="Body \(2\)" /);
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

describe('схлопывание одинаковых поддеревьев', () => {
  const box = { x: 0, y: 0, width: 100, height: 20 };
  const frame = (id: string, name: string, children: unknown[]) => ({
    id,
    name,
    type: 'FRAME',
    visible: true,
    absoluteBoundingBox: box,
    children,
  });
  const text = (id: string, characters: string) => ({
    id,
    name: characters,
    type: 'TEXT',
    visible: true,
    absoluteBoundingBox: box,
    characters,
    style: { fontFamily: 'Inter', fontWeight: 400, fontSize: 14 },
  });
  const rows = (prefix: string, last: string) =>
    Array.from({ length: 6 }, (_, row) =>
      text(`${prefix}${row}`, row === 5 ? last : `Строка ${row}`)
    );
  // Группы 1 и 2 одинаковые, поэтому в первой карточке вторая группа тоже схлопывается.
  const card = (n: number, last = 'Итого') =>
    frame(`${n}:0`, 'Card', [
      frame(`${n}:1`, 'Group', rows(`${n}:1`, 'Итого')),
      frame(`${n}:2`, 'Group', rows(`${n}:2`, 'Итого')),
      ...[3, 4, 5, 6].map((group) =>
        frame(`${n}:${group}`, `Group ${'x'.repeat(group)}`, rows(`${n}:${group}`, last))
      ),
    ]);

  test('копия ссылается на первое вхождение, строка копии остаётся полной', async () => {
    const document = await root([card(10), card(20)]);
    const full = document.renderWithin(Infinity);

    const text = document.renderWithin(full.length - 1);

    expect(text).not.toContain('DEPTH');
    expect(text).toMatch(/^У нод с children=same-as/m);
    expect(text).toMatch(/"Group" #10:2 .*children=same-as:#10:1\n/);
    expect(text).toMatch(/"Card" #20:0 template=\S+ children=same-as:#10:0\n/);
    expect(text).not.toContain('#20:1');
  });

  test.each([
    { case: 'текст отличается', depth: undefined },
    { case: 'копии расходятся ниже среза глубины', depth: 2 },
  ])('не схлопывает, если $case', async ({ depth }) => {
    const document = await root([card(10), card(20, 'Итого: 5')]);
    const uncollapsed = document.renderWithin(Infinity, depth);

    const text = document.renderWithin(uncollapsed.length - 1, depth);

    expect(text).not.toMatch(/#20:0 .*same-as/);
  });

  test('ответ, который помещается в лимит, не схлопывается', async () => {
    const document = await root([card(10), card(20)]);
    const full = document.renderWithin(Infinity);

    expect(document.renderWithin(full.length)).toBe(full);
    expect(full).not.toContain('same-as');
  });
});

describe('свойства инстанса', () => {
  const node = (id: string, type: string, extra: Record<string, unknown> = {}) => ({
    id,
    name: id,
    type,
    visible: true,
    absoluteBoundingBox: { x: 0, y: 0, width: 100, height: 20 },
    ...extra,
  });
  const text = (id: string, characters: string, key: string, visible = true) =>
    node(id, 'TEXT', {
      visible,
      characters,
      style: { fontFamily: 'Inter', fontWeight: 400, fontSize: 14 },
      componentPropertyReferences: { characters: key },
    });

  test('выводит только свойства, привязанные к слоям инстанса', async () => {
    const document = await root([
      node('1:2', 'INSTANCE', {
        componentId: '9:1',
        componentProperties: {
          'Title#1:1': { type: 'TEXT', value: 'Заголовок' },
          'Content#1:2': { type: 'TEXT', value: 'Мёртвый текст' },
          'Hint#1:3': { type: 'TEXT', value: 'Скрытая подсказка' },
          'Show hint#1:4': { type: 'BOOLEAN', value: false },
          'Label#1:5': { type: 'TEXT', value: 'Кнопка' },
          Size: { type: 'VARIANT', value: 'Large' },
        },
        children: [
          text('1:3', 'Заголовок', 'Title#1:1'),
          node('1:4', 'FRAME', {
            visible: false,
            componentPropertyReferences: { visible: 'Show hint#1:4' },
            children: [text('1:5', 'Скрытая подсказка', 'Hint#1:3')],
          }),
          node('1:6', 'INSTANCE', {
            componentId: '9:2',
            componentProperties: { 'Label#7:1': { type: 'TEXT', value: 'Своя' } },
            children: [text('1:7', 'Кнопка', 'Label#1:5')],
          }),
        ],
      }),
      node('2:1', 'INSTANCE', {
        componentId: '9:1',
        componentProperties: { 'Content#1:2': { type: 'TEXT', value: 'Мёртвый текст' } },
      }),
    ]);
    const output = document.renderWithin(Infinity);

    expect(output).toMatch(
      /#1:2 .*componentProperties=\{"Title":"Заголовок","Show hint":false,"Label":"Кнопка"\}\n/
    );
    expect(output).toMatch(/#1:6 [^\n]*componentId=9:2\n/);
    expect(output).not.toContain('Мёртвый текст');
    expect(output).not.toMatch(/#2:1 .*componentProperties/);
  });
});
