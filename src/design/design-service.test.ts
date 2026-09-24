import { describe, expect, test } from 'vitest';
import { DESIGN_MAX_CHARS } from '../config.ts';
import { DesignService } from './design-service.ts';
import { DesignTooLargeError } from './errors.ts';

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

function service(maxChars = DESIGN_MAX_CHARS) {
  const exporter = { export: async (_fileKey: string, nodeId: string) => ({ nodeId, data }) };
  return new DesignService({ exporter, maxChars });
}

describe('DesignService', () => {
  test('без ограничений выводит всё дерево без заголовка глубины', async () => {
    const text = await service().get('key', '1:0');

    expect(text).not.toContain('DEPTH');
    expect(text).toContain(`Level ${MAX_DEPTH}`);
  });

  test('явная глубина обрезает дерево', async () => {
    const text = await service().get('key', '1:0', 1);

    expect(text).toMatch(/^DEPTH: 1\n/);
    expect(text).not.toContain('уменьшена');
    expect(text).not.toContain('Level 2');
    expect(text).toContain('children=truncated');
  });

  test('уменьшает глубину, пока ответ не влезет в лимит', async () => {
    const full = await service().get('key', '1:0');
    const maxChars = full.length - 1;

    const text = await service(maxChars).get('key', '1:0');

    expect(text.length).toBeLessThanOrEqual(maxChars);
    expect(text).toMatch(new RegExp(`^DEPTH: \\d, уменьшена с ${MAX_DEPTH} `));
  });

  test('если не влезает даже корень, бросает DesignTooLargeError', async () => {
    await expect(service(10).get('key', '1:0')).rejects.toBeInstanceOf(DesignTooLargeError);
  });
});
