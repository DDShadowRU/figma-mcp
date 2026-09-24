import { expect, test } from 'vitest';
import type { BrowserManager } from '../browser/browser-manager.ts';
import type { AssetStore } from '../assets/asset-store.ts';
import type { DesignService } from '../design/design-service.ts';
import type { FigmaImages } from '../figma/figma-images.ts';
import type { FigmaNodes } from '../figma/figma-nodes.ts';
import type { FigmaTabPool } from '../figma/figma-tab-pool.ts';
import { createHttpApp } from './app.ts';

const PORT = 3777;

function app() {
  return createHttpApp({
    port: PORT,
    tabs: { size: 0 } as FigmaTabPool,
    browsers: { isRunning: false } as BrowserManager,
    nodes: {} as FigmaNodes,
    images: {} as FigmaImages,
    assets: {} as AssetStore,
    design: {} as DesignService,
  });
}

test.each([`127.0.0.1:${PORT}`, `localhost:${PORT}`])('Host %s пропускается', async (host) => {
  const response = await app().inject({ method: 'GET', url: '/api/health', headers: { host } });
  expect(response.statusCode).toBe(200);
});

test.each(['evil.example:3777', `127.0.0.1:${PORT + 1}`, 'localhost'])(
  'Host %s отклоняется',
  async (host) => {
    const response = await app().inject({ method: 'POST', url: '/mcp', headers: { host } });
    expect(response.statusCode).toBe(403);
  }
);
