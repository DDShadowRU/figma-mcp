import { z } from 'zod';

export const fileKeySchema = z
  .string()
  .regex(/^[A-Za-z0-9]{10,64}$/, 'Ожидается fileKey файла Figma, а не ссылка');

export function fileUrl(fileKey: string): string {
  return `https://www.figma.com/design/${fileKey}`;
}

export const nodeIdSchema = z
  .string()
  .regex(
    /^I?\d+(?:[:-]|%3A)\d+(?:(?:;|%3B)I?\d+(?:[:-]|%3A)\d+)*$/i,
    'Ожидается id ноды вида 1:23 или 1-23'
  );

export function normalizeNodeId(nodeId: string): string {
  return decodeURIComponent(nodeId).replaceAll('-', ':');
}

export const imageRefSchema = z.string().regex(/^[0-9a-f]{40}$/, 'imageRef из get_design');
