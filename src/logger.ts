import { SERVER_NAME } from './config.ts';
import { PublicError } from './errors.ts';

export function log(message: string): void {
  process.stderr.write(`[${SERVER_NAME}] ${message}\n`);
}

export function formatError(error: unknown): string {
  if (error instanceof PublicError) {
    const cause = error.cause === undefined ? [] : [`cause: ${formatError(error.cause)}`];

    return [`${error.name}: ${error.message}`, ...error.details, ...cause].join('\n  ');
  }
  return error instanceof Error ? (error.stack ?? error.message) : String(error);
}
