import { vi } from 'vitest';

vi.mock('../src/logger.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/logger.ts')>()),
  log: vi.fn(),
}));
