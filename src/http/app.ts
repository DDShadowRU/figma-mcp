import Fastify, { type FastifyInstance } from 'fastify';
import type { ToolDeps } from '../mcp/server.ts';
import { debugRoutes, type DebugRoutesDeps } from './debug-routes.ts';
import { mcpRoutes } from './mcp-routes.ts';

export interface HttpAppDeps extends DebugRoutesDeps, ToolDeps {
  port: number;
  debugApi: boolean;
}

export function createHttpApp({ port, debugApi, ...deps }: HttpAppDeps): FastifyInstance {
  const app = Fastify({ bodyLimit: 10 * 1024 * 1024 });

  const allowedHosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
  app.addHook('onRequest', async (request, reply) => {
    if (!allowedHosts.has(request.headers.host ?? '')) {
      return reply.code(403).send({ error: 'Forbidden', message: 'Недопустимый Host' });
    }
  });

  app.register(mcpRoutes(deps));
  if (debugApi) {
    app.register(debugRoutes(deps), { prefix: '/api' });
  }

  return app;
}
