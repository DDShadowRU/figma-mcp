import Fastify, { type FastifyInstance } from 'fastify';
import { debugApi, type DebugApiDeps } from './debug-api.ts';
import type { ToolDeps } from '../mcp/server.ts';
import { mcpRoutes } from './mcp-routes.ts';

export interface HttpAppDeps extends DebugApiDeps, ToolDeps {
  port: number;
}

export function createHttpApp({ port, ...deps }: HttpAppDeps): FastifyInstance {
  const app = Fastify({ bodyLimit: 10 * 1024 * 1024 });

  const allowedHosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
  app.addHook('onRequest', async (request, reply) => {
    if (!allowedHosts.has(request.headers.host ?? '')) {
      return reply.code(403).send({ error: 'Forbidden', message: 'Недопустимый Host' });
    }
  });

  app.register(mcpRoutes(deps));
  app.register(debugApi(deps), { prefix: '/api' });

  return app;
}
