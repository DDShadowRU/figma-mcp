import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { z } from 'zod';

export const SERVER_NAME = 'figma-mcp';
export const SERVER_VERSION = '0.1.0';

export const HOST = '127.0.0.1';
export const PORT = z.coerce
  .number()
  .int()
  .min(1)
  .max(65535)
  .default(3777)
  .parse(process.env.FIGMA_MCP_PORT || undefined);

export const GPU = z
  .stringbool()
  .default(true)
  .parse(process.env.FIGMA_MCP_GPU || undefined);

export const DEBUG_API = z
  .stringbool()
  .default(false)
  .parse(process.env.FIGMA_MCP_DEBUG || undefined);

// Claude Code обрезает ответ MCP на 25 тыс. токенов, это около 100 тыс. символов.
export const DESIGN_MAX_CHARS = 80_000;

export const TAB_IDLE_TTL_MS = 10 * 60_000;
export const TAB_LOAD_TIMEOUT_MS = 90_000;

export const PROFILE_DIR = resolve(
  process.env.FIGMA_MCP_PROFILE_DIR ||
    join(
      process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share'),
      SERVER_NAME,
      'chrome-profile'
    )
);

export const ASSETS_DIR = resolve(
  process.env.FIGMA_MCP_ASSETS_DIR || join(tmpdir(), SERVER_NAME, 'assets')
);
