import type { Frame, Page } from 'puppeteer-core';
import { FigmaTabPool } from '../../src/figma/figma-tab-pool.ts';
import { FigmaTab } from '../../src/figma/figma-tab.ts';
import type { FakeFigma } from './fake-figma.ts';

const noop = () => {};

// Выражение для страницы собирает настоящий FigmaTab, поэтому in-page функция
// со ссылкой на импорт модуля упадёт и здесь.
export function fakeTabPool(figma: FakeFigma): FigmaTabPool {
  const frame = {
    detached: false,
    async evaluate(expression: string) {
      const result: unknown = await new Function('window', `return ${expression}`)({ figma });
      return result === undefined ? undefined : JSON.parse(JSON.stringify(result));
    },
  };
  const page = {
    browser: () => ({ on: noop, off: noop }),
    on: noop,
    off: noop,
    close: async () => {},
  };
  const open = async (key: string) =>
    new FigmaTab(key, page as unknown as Page, frame as unknown as Frame);

  return new FigmaTabPool({ factory: { open }, idleTtlMs: 60_000, onEmpty: noop });
}
