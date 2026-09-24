import { setTimeout as sleep } from 'node:timers/promises';
import type { Page } from 'puppeteer-core';
import { describe, expect, test } from 'vitest';
import { TabClosedError } from '../browser/tab-pool.ts';
import {
  FigmaAuthError,
  FigmaFileUnavailableError,
  FigmaLoadError,
  FigmaReadOnlyError,
} from './errors.ts';
import { FigmaTab } from './figma-tab.ts';
import { FigmaTabLoader } from './figma-tab-loader.ts';

const FILE_KEY = 'TestFileKey0';

interface PageScript {
  status?: number;
  gotoError?: Error;
  redirectTo?: string;
  readyAfterPolls?: number;
  readOnly?: boolean;
}

class FakePage {
  closed = false;
  #url = 'about:blank';
  #polls = 0;
  readonly #script: PageScript;

  constructor(script: PageScript) {
    this.#script = script;
  }

  url(): string {
    return this.#url;
  }

  async goto(url: string, { signal }: { signal: AbortSignal }) {
    signal.throwIfAborted();
    if (this.#script.gotoError) {
      throw this.#script.gotoError;
    }
    this.#url = this.#script.redirectTo ?? url;
    return { status: () => this.#script.status ?? 200 };
  }

  frames() {
    const ready = ++this.#polls > (this.#script.readyAfterPolls ?? 0);
    return [{ detached: false, evaluate: async () => ready }];
  }

  async evaluate(): Promise<boolean> {
    return this.#script.readOnly ?? false;
  }

  async title(): Promise<string> {
    return 'Figma';
  }

  async close(): Promise<void> {
    this.closed = true;
  }
}

function open(
  script: PageScript,
  { loadTimeoutMs = 1000, signal = new AbortController().signal } = {}
) {
  const page = new FakePage(script);
  const loader = new FigmaTabLoader(
    { newPage: async () => page as unknown as Page },
    { loadTimeoutMs, pollIntervalMs: 1 }
  );
  return { page, result: loader.open(FILE_KEY, signal) };
}

test('ждёт Plugin API и возвращает вкладку', async () => {
  const { page, result } = open({ readyAfterPolls: 3 });

  const tab = await result;

  expect(tab).toBeInstanceOf(FigmaTab);
  expect(tab.fileKey).toBe(FILE_KEY);
  expect(page.closed).toBe(false);
});

describe('ошибки закрывают страницу', () => {
  test.each([
    { case: 'HTTP 404', script: { status: 404 }, error: FigmaFileUnavailableError },
    {
      case: 'редирект на логин',
      script: {
        redirectTo: 'https://www.figma.com/login?cont=%2Fdesign',
        readyAfterPolls: Infinity,
      },
      error: FigmaAuthError,
    },
    {
      case: 'файл только для просмотра',
      script: { readOnly: true, readyAfterPolls: Infinity },
      error: FigmaReadOnlyError,
    },
    {
      case: 'сетевая ошибка',
      script: { gotoError: new Error('net::ERR_FAILED') },
      error: FigmaLoadError,
    },
  ])('$case', async ({ script, error }) => {
    const { page, result } = open(script);

    await expect(result).rejects.toBeInstanceOf(error);
    expect(page.closed).toBe(true);
  });

  test('таймаут загрузки', async () => {
    const { page, result } = open({ readyAfterPolls: Infinity }, { loadTimeoutMs: 20 });

    await expect(result).rejects.toBeInstanceOf(FigmaLoadError);
    expect(page.closed).toBe(true);
  });
});

test('отмена из пула пробрасывает причину отмены, а не ошибку загрузки', async () => {
  const controller = new AbortController();
  const { page, result } = open({ readyAfterPolls: Infinity }, { signal: controller.signal });

  await sleep(5);
  controller.abort(new TabClosedError(FILE_KEY));

  await expect(result).rejects.toBeInstanceOf(TabClosedError);
  expect(page.closed).toBe(true);
});
