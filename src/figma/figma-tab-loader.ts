import { setTimeout as sleep } from 'node:timers/promises';
import type { Page } from 'puppeteer-core';
import type { Chrome } from '../browser/chrome.ts';
import type { TabFactory } from '../browser/tab-pool.ts';
import { PublicError } from '../errors.ts';
import {
  FigmaAuthError,
  FigmaFileRedirectError,
  FigmaFileUnavailableError,
  FigmaLoadError,
  FigmaReadOnlyError,
} from './errors.ts';
import { FigmaTab, findPluginApiFrame } from './figma-tab.ts';
import { fileUrl } from './identifiers.ts';

const POLL_INTERVAL_MS = 500;

// Внутренний redux-стор Figma, не публичный API. Если он пропадёт или поменяется,
// файл без права редактирования просто упадёт по таймауту.
function readOnlyProbe(fileKey: string): string {
  return `(() => {
    const state = window.store?.getState?.();
    const file = state?.openFile;
    return Boolean(
      state?.isOpenFileLoadedFromLiveGraph &&
        file?.key === ${JSON.stringify(fileKey)} &&
        file.canEdit === false &&
        file.canEditCanvas === false
    );
  })()`;
}

export interface FigmaTabLoaderOptions {
  loadTimeoutMs: number;
  pollIntervalMs?: number;
}

export class FigmaTabLoader implements TabFactory<FigmaTab> {
  readonly #chrome: Pick<Chrome, 'newPage'>;
  readonly #loadTimeoutMs: number;
  readonly #pollIntervalMs: number;

  constructor(
    chrome: Pick<Chrome, 'newPage'>,
    { loadTimeoutMs, pollIntervalMs = POLL_INTERVAL_MS }: FigmaTabLoaderOptions
  ) {
    this.#chrome = chrome;
    this.#loadTimeoutMs = loadTimeoutMs;
    this.#pollIntervalMs = pollIntervalMs;
  }

  async open(fileKey: string, signal: AbortSignal): Promise<FigmaTab> {
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(this.#loadTimeoutMs)]);
    const page = await this.#chrome.newPage();
    try {
      deadline.throwIfAborted();

      const response = await page.goto(fileUrl(fileKey), {
        waitUntil: 'domcontentloaded',
        timeout: 0,
        signal: deadline,
      });
      const status = response?.status() ?? 0;
      if (status >= 400) {
        throw new FigmaFileUnavailableError(fileKey, [`HTTP ${status} ${page.url()}`]);
      }

      return await this.#waitForPluginApi(fileKey, page, deadline);
    } catch (error) {
      const failure =
        error instanceof PublicError ? error : await this.#loadError(fileKey, page, error);
      await page.close().catch(() => {});
      signal.throwIfAborted();

      throw failure;
    }
  }

  async #waitForPluginApi(fileKey: string, page: Page, deadline: AbortSignal): Promise<FigmaTab> {
    const readOnly = readOnlyProbe(fileKey);

    for (;;) {
      deadline.throwIfAborted();
      const url = new URL(page.url());
      if (url.pathname.startsWith('/login')) {
        throw new FigmaAuthError([`redirect ${url}`]);
      }
      if (url.pathname === '/files' || url.pathname.startsWith('/files/')) {
        throw new FigmaFileRedirectError([`redirect ${url}`]);
      }

      const frame = await findPluginApiFrame(page);
      if (frame) {
        return new FigmaTab(fileKey, page, frame);
      }

      if ((await page.evaluate(readOnly).catch(() => false)) === true) {
        throw new FigmaReadOnlyError(fileKey);
      }

      await sleep(this.#pollIntervalMs, undefined, { signal: deadline });
    }
  }

  async #loadError(fileKey: string, page: Page, error: unknown): Promise<FigmaLoadError> {
    const title = await page.title().catch(() => '');

    return new FigmaLoadError(fileKey, [`url ${page.url()}`, `title "${title}"`], {
      cause: error,
    });
  }
}
