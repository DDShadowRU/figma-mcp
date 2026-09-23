import type { PluginAPI } from '@figma/plugin-typings/plugin-api-standalone.js';
import { TabPool } from '../tabs/tab-pool.ts';
import type { FigmaTab } from './figma-tab.ts';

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
