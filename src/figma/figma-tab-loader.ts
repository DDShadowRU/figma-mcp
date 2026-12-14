import { setTimeout as sleep } from 'node:timers/promises';
import type { Page } from 'puppeteer-core';
import type { Chrome } from '../browser/chrome.ts';
import type { TabFactory } from '../browser/tab-pool.ts';
import { PublicError } from '../errors.ts';
import {
  FigmaAuthError,
  FigmaFileUnavailableError,
  FigmaLoadError,
  FigmaReadOnlyError,
} from './errors.ts';
import { FigmaTab, findPluginApiFrame } from './figma-tab.ts';
import { fileUrl } from './identifiers.ts';

const POLL_INTERVAL_MS = 500;
const READ_ONLY_CHECK_INTERVAL_MS = 30_000;
const SESSION_CHECK_TIMEOUT_MS = 5000;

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

export interface RedirectProbe {
  webgl: string | null;
  sessionStatus: number | null;
  loggedIn: boolean | null;
}

// /api/session/state - внутренний API веб-клиента Figma, им он узнаёт текущего пользователя.
const REDIRECT_PROBE = `(async () => {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
  const info = gl?.getExtension('WEBGL_debug_renderer_info');
  const webgl = gl ? String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : null;
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  try {
    const response = await fetch('/api/session/state', {
      signal: AbortSignal.timeout(${SESSION_CHECK_TIMEOUT_MS}),
    });
    const body = response.status === 200 ? await response.json().catch(() => null) : null;
    const loggedIn = Array.isArray(body?.meta?.users) ? body.meta.users.length > 0 : null;
    return { webgl, sessionStatus: response.status, loggedIn };
  } catch {
    return { webgl, sessionStatus: null, loggedIn: null };
  }
})()`;

// Без сессии /api/session/state отвечает 202 с пустым телом, а не 401.
function sessionState({
  sessionStatus,
  loggedIn,
}: RedirectProbe): 'alive' | 'logged-out' | 'unknown' {
  if (sessionStatus === 200 && loggedIn !== null) return loggedIn ? 'alive' : 'logged-out';
  if (sessionStatus === 202 || sessionStatus === 401 || sessionStatus === 403) return 'logged-out';
  return 'unknown';
}

export interface FigmaTabLoaderOptions {
  loadTimeoutMs: number;
  pollIntervalMs?: number;
  readOnlyCheckIntervalMs?: number;
}

export class FigmaTabLoader implements TabFactory<FigmaTab> {
  readonly #chrome: Pick<Chrome, 'newPage'>;
  readonly #loadTimeoutMs: number;
  readonly #pollIntervalMs: number;
  readonly #readOnlyCheckIntervalMs: number;

  constructor(
    chrome: Pick<Chrome, 'newPage'>,
    {
      loadTimeoutMs,
      pollIntervalMs = POLL_INTERVAL_MS,
      readOnlyCheckIntervalMs = READ_ONLY_CHECK_INTERVAL_MS,
    }: FigmaTabLoaderOptions
  ) {
    this.#chrome = chrome;
    this.#loadTimeoutMs = loadTimeoutMs;
    this.#pollIntervalMs = pollIntervalMs;
    this.#readOnlyCheckIntervalMs = readOnlyCheckIntervalMs;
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
    let nextReadOnlyCheck = Date.now() + this.#readOnlyCheckIntervalMs;

    for (;;) {
      deadline.throwIfAborted();
      const url = new URL(page.url());
      if (url.pathname.startsWith('/login')) {
        throw new FigmaAuthError([`redirect ${url}`]);
      }
      if (url.pathname === '/files' || url.pathname.startsWith('/files/')) {
        throw await this.#redirectError(fileKey, page, url);
      }

      const frame = await findPluginApiFrame(page);
      if (frame) {
        return new FigmaTab(fileKey, page, frame);
      }

      if (Date.now() >= nextReadOnlyCheck) {
        if ((await page.evaluate(readOnly).catch(() => false)) === true) {
          throw new FigmaReadOnlyError(fileKey);
        }
        nextReadOnlyCheck = Date.now() + this.#readOnlyCheckIntervalMs;
      }

      await sleep(this.#pollIntervalMs, undefined, { signal: deadline });
    }
  }

  // Редактор Figma уводит на список недавних файлов, когда не может открыть файл:
  // в браузере нет WebGL или оборвался запрос метаданных. Сессия при этом обычно
  // жива, поэтому просить войти заново можно только после явной проверки.
  async #redirectError(fileKey: string, page: Page, url: URL): Promise<PublicError> {
    const redirect = `redirect ${url}`;
    const probe = (await page.evaluate(REDIRECT_PROBE).catch(() => null)) as RedirectProbe | null;
    if (!probe) {
      return new FigmaLoadError(fileKey, [redirect, 'проверка сессии не выполнилась']);
    }
    const session = sessionState(probe);
    const details = [
      redirect,
      `session ${session} (HTTP ${probe.sessionStatus ?? 'failed'})`,
      `webgl ${probe.webgl ?? 'unavailable'}`,
    ];

    return session === 'logged-out'
      ? new FigmaAuthError(details)
      : new FigmaLoadError(fileKey, details);
  }

  async #loadError(fileKey: string, page: Page, error: unknown): Promise<FigmaLoadError> {
    const title = await page.title().catch(() => '');

    return new FigmaLoadError(fileKey, [`url ${page.url()}`, `title "${title}"`], {
      cause: error,
    });
  }
}
