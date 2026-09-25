import { Chrome } from './browser/chrome.ts';
import {
  ASSETS_DIR,
  DEBUG_API,
  GPU,
  HOST,
  PORT,
  PROFILE_DIR,
  TAB_IDLE_TTL_MS,
  TAB_LOAD_TIMEOUT_MS,
} from './config.ts';
import { FigmaImages } from './figma/figma-images.ts';
import { FigmaNodes } from './figma/figma-nodes.ts';
import { FigmaTabPool } from './figma/figma-tab.ts';
import { FigmaTabLoader } from './figma/figma-tab-loader.ts';
import { createHttpApp } from './http/app.ts';
import { AssetStore } from './images/asset-store.ts';
import { formatError, log } from './logger.ts';

async function main(): Promise<void> {
  const chrome = new Chrome({ profileDir: PROFILE_DIR, headless: true, gpu: GPU });
  const tabs = new FigmaTabPool({
    factory: new FigmaTabLoader(chrome, { loadTimeoutMs: TAB_LOAD_TIMEOUT_MS }),
    idleTtlMs: TAB_IDLE_TTL_MS,
    onEmpty: () => {
      chrome.close().catch((error: unknown) => log(`browser close failed: ${formatError(error)}`));
    },
  });
  const nodes = new FigmaNodes(tabs);
  const images = new FigmaImages(tabs);
  const assets = new AssetStore(ASSETS_DIR);
  const app = createHttpApp({
    tabs,
    nodes,
    images,
    assets,
    chrome,
    port: PORT,
    debugApi: DEBUG_API,
  });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    log(`received ${signal}`);
    await app.close();
    await tabs.closeAll();
    await chrome.close();
    process.exit(0);
  };

  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
    process.on(signal, () => void shutdown(signal));
  }

  await app.listen({ host: HOST, port: PORT });
  log(`listening on http://${HOST}:${PORT} (mcp: /mcp${DEBUG_API ? ', debug: /api' : ''})`);
}

main().catch((error: unknown) => {
  log(`fatal error: ${formatError(error)}`);
  process.exit(1);
});
