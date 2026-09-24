import { optimize, type Config } from 'svgo';
import { formatError, log } from '../logger.ts';

const SVGO_CONFIG: Config = {
  plugins: [
    {
      name: 'preset-default',
      params: {
        overrides: {
          // Figma задаёт картинки в pattern матрицей в единицах objectBoundingBox (0..1),
          // округление до 3 знаков по умолчанию заметно сдвигает и масштабирует картинку.
          convertTransform: { floatPrecision: 6, transformPrecision: 8 },
          cleanupIds: false,
          mergePaths: false,
          convertShapeToPath: false,
        },
      },
    },
  ],
};

// svgo не сжимает base64-картинки, но тратит сотни миллисекунд на разбор мегабайтных
// атрибутов, поэтому на время оптимизации они подменяются короткими метками.
export const DATA_URI = /data:[^"']+/g;
const DATA_URI_PLACEHOLDER = /data:,svgo-(\d+)/g;

export function optimizeSvg(data: Buffer): Buffer {
  const dataUris: string[] = [];
  const svg = data
    .toString('utf8')
    .replace(DATA_URI, (uri) => `data:,svgo-${dataUris.push(uri) - 1}`);

  try {
    const optimized = optimize(svg, SVGO_CONFIG).data;
    return Buffer.from(optimized.replace(DATA_URI_PLACEHOLDER, (_, index) => dataUris[index]!));
  } catch (error) {
    log(`svg optimization failed, saving original: ${formatError(error)}`);
    return data;
  }
}
