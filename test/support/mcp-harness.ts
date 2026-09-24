import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { onTestFinished } from 'vitest';
import { AssetStore } from '../../src/assets/asset-store.ts';
import { DESIGN_MAX_CHARS } from '../../src/config.ts';
import { DesignService } from '../../src/design/design-service.ts';
import { FigmaDesignExporter } from '../../src/figma/figma-design-exporter.ts';
import { FigmaImages } from '../../src/figma/figma-images.ts';
import { FigmaNodes } from '../../src/figma/figma-nodes.ts';
import { createMcpServer } from '../../src/mcp/server.ts';
import type { FakeFigma } from './fake-figma.ts';
import { fakeTabPool } from './fake-tab-pool.ts';

interface Harness {
  client: Client;
  assetsDir: string;
}

export async function connectClient(figma: FakeFigma): Promise<Harness> {
  const assetsDir = await mkdtemp(join(tmpdir(), 'figma-mcp-test-'));
  const tabs = fakeTabPool(figma);
  const server = createMcpServer({
    nodes: new FigmaNodes(tabs),
    images: new FigmaImages(tabs),
    assets: new AssetStore(assetsDir),
    design: new DesignService({
      exporter: new FigmaDesignExporter(tabs),
      maxChars: DESIGN_MAX_CHARS,
    }),
  });
  const client = new Client({ name: 'test', version: '0.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  // Клиент SDK проверяет structuredContent по outputSchema только после listTools.
  await client.listTools();

  onTestFinished(async () => {
    await client.close();
    await tabs.closeAll();
    await rm(assetsDir, { recursive: true, force: true });
  });

  return { client, assetsDir };
}
