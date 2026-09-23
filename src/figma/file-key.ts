import { z } from 'zod';

export const fileKeySchema = z
  .string()
  .regex(/^[A-Za-z0-9]{10,64}$/, 'Ожидается fileKey файла Figma, а не ссылка');

export function fileUrl(fileKey: string): string {
  return `https://www.figma.com/design/${fileKey}`;
}
