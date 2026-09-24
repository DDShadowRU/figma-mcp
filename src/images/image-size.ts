export const EXPORT_FORMATS = ['png', 'jpg', 'svg'] as const;

export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export type RasterFormat = 'png' | 'jpg' | 'gif' | 'webp';

export interface Size {
  width: number;
  height: number;
}

export function round(value: number): number {
  return Math.round(value * 100) / 100;
}

export function roundSize({ width, height }: Size): Size {
  return { width: round(width), height: round(height) };
}

// Размеры PNG лежат в чанке IHDR сразу после 8-байтовой сигнатуры и заголовка чанка.
function readPngSize(data: Buffer): Size {
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
}

// SOF0..SOF15, кроме DHT (C4), JPG (C8) и DAC (CC), которые делят с ними диапазон кодов.
function isStartOfFrame(marker: number): boolean {
  return marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
}

function readJpgSize(data: Buffer): Size {
  let offset = 2;
  while (offset + 9 <= data.length) {
    if (data[offset] !== 0xff) {
      break;
    }
    const marker = data.readUInt8(offset + 1);
    if (isStartOfFrame(marker)) {
      return { width: data.readUInt16BE(offset + 7), height: data.readUInt16BE(offset + 5) };
    }
    offset += 2 + data.readUInt16BE(offset + 2);
  }
  throw new Error('jpeg without SOF marker');
}

function readSvgSize(data: Buffer): Size {
  const tag = /<svg\b[^>]*>/.exec(data.toString('utf8'))?.[0];
  const width = tag && /\swidth="([\d.]+)"/.exec(tag)?.[1];
  const height = tag && /\sheight="([\d.]+)"/.exec(tag)?.[1];
  if (!width || !height) {
    throw new Error('svg without width/height attributes');
  }
  return { width: Number(width), height: Number(height) };
}

const READERS: Record<ExportFormat, (data: Buffer) => Size> = {
  png: readPngSize,
  jpg: readJpgSize,
  svg: readSvgSize,
};

export function readImageSize(format: ExportFormat, data: Buffer): Size {
  return READERS[format](data);
}

const SIGNATURES: [RasterFormat, (data: Buffer) => boolean][] = [
  ['png', (data) => data.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))],
  ['jpg', (data) => data.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))],
  ['gif', (data) => /^GIF8[79]a$/.test(data.toString('latin1', 0, 6))],
  [
    'webp',
    (data) => data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP',
  ],
];

export function detectImageFormat(data: Buffer): RasterFormat | undefined {
  return SIGNATURES.find(([, matches]) => matches(data))?.[0];
}
