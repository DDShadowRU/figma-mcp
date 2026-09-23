import { z } from 'zod';

export const nodeIdSchema = z
  .string()
  .regex(
    /^I?\d+(?:[:-]|%3A)\d+(?:(?:;|%3B)I?\d+(?:[:-]|%3A)\d+)*$/i,
    'Ожидается id ноды вида 1:23 или 1-23'
  );

export function normalizeNodeId(nodeId: string): string {
  return decodeURIComponent(nodeId).replaceAll('-', ':');
}
