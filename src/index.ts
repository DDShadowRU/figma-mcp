import { AssetStore } from './assets/asset-store.ts';
import { BrowserManager } from './browser/browser-manager.ts';
import {
  ASSETS_DIR,
  DESIGN_MAX_CHARS,
  GPU,
  HOST,
  PORT,
  PROFILE_DIR,
  TAB_IDLE_TTL_MS,
  TAB_LOAD_TIMEOUT_MS,
} from './config.ts';
import { DesignService } from './design/design-service.ts';
import { FigmaDesignExporter } from './figma/figma-design-exporter.ts';
import { FigmaImages } from './figma/figma-images.ts';
import { FigmaNodes } from './figma/figma-nodes.ts';
import { FigmaTabLoader } from './figma/figma-tab-loader.ts';
import { FigmaTabPool } from './figma/figma-tab-pool.ts';
import { createHttpApp } from './http/app.ts';
import { formatError, log } from './logger.ts';

async function main(): Promise<void> {
  const browsers = new BrowserManager({ profileDir: PROFILE_DIR, headless: true, gpu: GPU });
  const tabs = new FigmaTabPool({
    factory: new FigmaTabLoader(browsers, { loadTimeoutMs: TAB_LOAD_TIMEOUT_MS }),
    idleTtlMs: TAB_IDLE_TTL_MS,
    onEmpty: () => {
      browsers
        .close()
        .catch((error: unknown) => log(`browser close failed: ${formatError(error)}`));
    },
  });
  const nodes = new FigmaNodes(tabs);
  const images = new FigmaImages(tabs);
  const assets = new AssetStore(ASSETS_DIR);
  const design = new DesignService({
    exporter: new FigmaDesignExporter(tabs),
    maxChars: DESIGN_MAX_CHARS,
  });
  const app = createHttpApp({ tabs, nodes, images, assets, design, browsers, port: PORT });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    log(`received ${signal}`);
    await app.close();
    await tabs.closeAll();
    await browsers.close();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  await app.listen({ host: HOST, port: PORT });
  log(`listening on http://${HOST}:${PORT} (mcp: /mcp, debug: /api)`);
}

main().catch((error: unknown) => {
  log(`fatal error: ${formatError(error)}`);
  process.exit(1);
});
