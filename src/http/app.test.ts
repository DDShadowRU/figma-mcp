import { expect, test } from 'vitest';
import type { Chrome } from '../browser/chrome.ts';
import type { FigmaImages } from '../figma/figma-images.ts';
import type { FigmaNodes } from '../figma/figma-nodes.ts';
import type { FigmaTabPool } from '../figma/figma-tab.ts';
import type { AssetStore } from '../images/asset-store.ts';
import { createHttpApp } from './app.ts';

const PORT = 3777;

function app(debugApi = true) {
  return createHttpApp({
    port: PORT,
    debugApi,
    tabs: { size: 0 } as FigmaTabPool,
    chrome: { isRunning: false } as Chrome,
    nodes: {} as FigmaNodes,
    images: {} as FigmaImages,
    assets: {} as AssetStore,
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

test('без debugApi /api не регистрируется', async () => {
  const response = await app(false).inject({
    method: 'GET',
    url: '/api/health',
    headers: { host: `127.0.0.1:${PORT}` },
  });
  expect(response.statusCode).toBe(404);
});
