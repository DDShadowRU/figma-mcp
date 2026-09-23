import type { FastifyError, FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import type { BrowserManager } from '../browser/browser-manager.ts';
import { PublicError } from '../errors.ts';
import { fileKeySchema } from '../figma/file-key.ts';
import type { FigmaTabPool } from '../figma/figma-tab-pool.ts';
import type { FigmaTab } from '../figma/figma-tab.ts';
import type { TabSnapshot } from '../tabs/tab-pool.ts';

export interface DebugApiDeps {
  tabs: FigmaTabPool;
  browsers: BrowserManager;
}

const FileKeyParams = z.object({ fileKey: fileKeySchema });
const EvalBody = z.object({ code: z.string() });

async function describeTab({
  key,
  tab,
  openedAt,
  lastAccessAt,
  expiresAt,
  activeCalls,
}: TabSnapshot<FigmaTab>) {
  return {
    fileKey: key,
    state: tab ? 'ready' : 'loading',
    url: tab?.page.url() ?? null,
    title: tab ? await tab.page.title().catch(() => null) : null,
    openedAt: new Date(openedAt).toISOString(),
    lastAccessAt: new Date(lastAccessAt).toISOString(),
    expiresAt: expiresAt === null ? null : new Date(expiresAt).toISOString(),
    activeCalls,
  };
}

export function debugApi({ tabs, browsers }: DebugApiDeps): FastifyPluginAsync {
  return async (app) => {
    app.setErrorHandler((error: FastifyError, _request, reply) => {
      const status = error instanceof z.ZodError ? 400 : (error.statusCode ?? 500);

      return reply.code(status).send({
        error: error.name,
        message: error.message,
        details: error instanceof PublicError ? error.details : undefined,
        stack: status >= 500 && !(error instanceof PublicError) ? error.stack : undefined,
      });
    });

    app.get('/health', async () => ({
      browserRunning: browsers.isRunning,
      tabs: tabs.size,
    }));

    app.get('/tabs', () => Promise.all(tabs.list().map(describeTab)));

    app.post('/tabs', async (request) => {
      const { fileKey } = FileKeyParams.parse(request.body);
      await tabs.use(fileKey, () => {});
      const snapshot = tabs.snapshot(fileKey);

      return snapshot && describeTab(snapshot);
    });

    app.delete('/tabs', async (_request, reply) => {
      await tabs.closeAll();
      return reply.code(204).send();
    });

    app.delete('/tabs/:fileKey', async (request, reply) => {
      const { fileKey } = FileKeyParams.parse(request.params);
      const closed = await tabs.close(fileKey);

      return reply.code(closed ? 204 : 404).send();
    });

    app.post('/tabs/:fileKey/eval', async (request) => {
      const { fileKey } = FileKeyParams.parse(request.params);
      const { code } = EvalBody.parse(request.body);
      const startedAt = performance.now();
      const result = await tabs.use(fileKey, (tab) => tab.evaluateCode(code));

      return { result, durationMs: Math.round(performance.now() - startedAt) };
    });

    app.get('/tabs/:fileKey/screenshot', async (request, reply) => {
      const { fileKey } = FileKeyParams.parse(request.params);
      const tab = tabs.peek(fileKey);
      if (!tab) {
        return reply
          .code(404)
          .send({ error: 'NotFound', message: `Вкладка ${fileKey} не открыта` });
      }

      return reply.type('image/png').send(Buffer.from(await tab.screenshot()));
    });
  };
}
