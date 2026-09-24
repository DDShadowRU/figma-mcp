import { convert } from 'svg-vectordrawable';
import { DATA_URI } from './svg-optimizer.ts';

export interface VectorDrawable {
  data: Buffer;
  warnings?: string[];
}

// Картинки VectorDrawable не поддерживает, а разбор мегабайтных data URI в svgo
// занимает сотни миллисекунд.
export function toVectorDrawable(svg: Buffer): VectorDrawable {
  const { xml, warnings } = convert(svg.toString('utf8').replace(DATA_URI, 'data:,'));
  const messages = [...new Set(warnings.map(({ message }) => message))];

  return { data: Buffer.from(xml), warnings: messages.length > 0 ? messages : undefined };
}
