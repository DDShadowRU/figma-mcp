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
import { FigmaTabLoader, type RedirectProbe } from './figma-tab-loader.ts';

const FILE_KEY = 'TestFileKey0';

interface PageScript {
  status?: number;
  gotoError?: Error;
  redirectTo?: string;
  redirectAfterPolls?: number;
  readyAfterPolls?: number;
  readOnly?: boolean;
  redirectProbe?: RedirectProbe | Error;
}

const LIVE_SESSION: RedirectProbe = { webgl: 'ANGLE (NVIDIA)', sessionStatus: 200, loggedIn: true };
const RECENTS_URL =
  'https://www.figma.com/files/team/123/recents-and-sharing/recently-viewed?fuid=456';

class FakePage {
  closed = false;
  readOnlyChecks = 0;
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
    this.#url =
      this.#script.redirectAfterPolls === undefined ? (this.#script.redirectTo ?? url) : url;
    return { status: () => this.#script.status ?? 200 };
  }

  frames() {
    const ready = ++this.#polls > (this.#script.readyAfterPolls ?? 0);
    if (this.#polls === this.#script.redirectAfterPolls && this.#script.redirectTo) {
      this.#url = this.#script.redirectTo;
    }
    return [{ detached: false, evaluate: async () => ready }];
  }

  async evaluate(expression: string): Promise<unknown> {
    if (expression.includes('/api/session/state')) {
      const probe = this.#script.redirectProbe;
      if (probe === undefined) throw new Error('redirectProbe не задан');
      if (probe instanceof Error) throw probe;
      return probe;
    }
    this.readOnlyChecks++;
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
  { loadTimeoutMs = 1000, readOnlyCheckIntervalMs = 0, signal = new AbortController().signal } = {}
) {
  const page = new FakePage(script);
  const loader = new FigmaTabLoader(
    { newPage: async () => page as unknown as Page },
    { loadTimeoutMs, pollIntervalMs: 1, readOnlyCheckIntervalMs }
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

test('права на файл проверяются не на каждом опросе', async () => {
  const { page, result } = open({ readyAfterPolls: 5 }, { readOnlyCheckIntervalMs: 60_000 });

  await result;

  expect(page.readOnlyChecks).toBe(0);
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

describe('редирект на список файлов', () => {
  test.each([
    {
      case: 'при живой сессии без WebGL просит повторить, а не войти',
      redirectProbe: { ...LIVE_SESSION, webgl: null },
      error: FigmaLoadError,
      details: ['session alive (HTTP 200)', 'webgl unavailable'],
    },
    {
      case: 'без сессии просит войти',
      redirectProbe: { ...LIVE_SESSION, sessionStatus: 202, loggedIn: null },
      error: FigmaAuthError,
      details: ['session logged-out (HTTP 202)', 'webgl ANGLE (NVIDIA)'],
    },
    {
      case: 'при сбое запроса сессии просит повторить',
      redirectProbe: { ...LIVE_SESSION, sessionStatus: null, loggedIn: null },
      error: FigmaLoadError,
      details: ['session unknown (HTTP failed)', 'webgl ANGLE (NVIDIA)'],
    },
    {
      case: 'если проверка не выполнилась, просит повторить',
      redirectProbe: new Error('Execution context was destroyed'),
      error: FigmaLoadError,
      details: ['проверка сессии не выполнилась'],
    },
  ])('$case', async ({ redirectProbe, error, details }) => {
    const { page, result } = open({
      redirectTo: RECENTS_URL,
      redirectAfterPolls: 2,
      readyAfterPolls: Infinity,
      redirectProbe,
    });

    await expect(result).rejects.toBeInstanceOf(error);
    await expect(result).rejects.toMatchObject({
      details: [`redirect ${RECENTS_URL}`, ...details],
    });
    expect(page.closed).toBe(true);
  });
});
