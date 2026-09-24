import type { PluginAPI } from '@figma/plugin-typings/plugin-api-standalone.js';
import type { Frame, Page } from 'puppeteer-core';
import { TabPool, type PooledTab } from '../browser/tab-pool.ts';
import { FigmaLoadError } from './errors.ts';

const PLUGIN_API_READY = 'Boolean(window.figma && window.figma.root)';

export async function findPluginApiFrame(page: Page): Promise<Frame | undefined> {
  for (const frame of page.frames()) {
    if (frame.detached) {
      continue;
    }
    const ready = await frame.evaluate(PLUGIN_API_READY).catch(() => false);
    if (ready === true) {
      return frame;
    }
  }
  return undefined;
}

export class FigmaTab implements PooledTab {
  readonly fileKey: string;
  readonly page: Page;
  #frame: Frame;

  constructor(fileKey: string, page: Page, frame: Frame) {
    this.fileKey = fileKey;
    this.page = page;
    this.#frame = frame;
  }

  evaluate<R>(fn: (figma: PluginAPI) => R): Promise<Awaited<R>>;
  evaluate<R, A>(fn: (figma: PluginAPI, arg: A) => R, arg: A): Promise<Awaited<R>>;
  evaluate(fn: (figma: PluginAPI, arg?: unknown) => unknown, arg?: unknown): Promise<unknown> {
    return this.#run(`(${fn.toString()})(window.figma, ${JSON.stringify(arg)})`);
  }

  evaluateCode(code: string): Promise<unknown> {
    return this.#run(`(async (figma) => {\n${code}\n})(window.figma)`);
  }

  screenshot(): Promise<Uint8Array> {
    return this.page.screenshot({ type: 'png' });
  }

  close(): Promise<void> {
    return this.page.close().catch(() => {});
  }

  onClose(listener: () => void): void {
    const browser = this.page.browser();
    const handle = () => {
      this.page.off('close', handle);
      this.page.off('error', handle);
      browser.off('disconnected', handle);
      listener();
    };
    this.page.on('close', handle);
    this.page.on('error', handle);
    browser.on('disconnected', handle);
  }

  async #run(expression: string): Promise<unknown> {
    if (this.#frame.detached) {
      const frame = await findPluginApiFrame(this.page);
      if (!frame) {
        throw new FigmaLoadError(this.fileKey, ['plugin api frame lost']);
      }
      this.#frame = frame;
    }

    return this.#frame.evaluate(expression);
  }
}

export class FigmaTabPool extends TabPool<FigmaTab> {
  evaluate<R>(fileKey: string, fn: (figma: PluginAPI) => R): Promise<Awaited<R>>;
  evaluate<R, A>(fileKey: string, fn: (figma: PluginAPI, arg: A) => R, arg: A): Promise<Awaited<R>>;
  evaluate(
    fileKey: string,
    fn: (figma: PluginAPI, arg?: unknown) => unknown,
    arg?: unknown
  ): Promise<unknown> {
    return this.use(fileKey, (tab) => tab.evaluate(fn, arg));
  }
}
