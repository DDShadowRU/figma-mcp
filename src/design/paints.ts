import { visualsExtractor, type ExtractorFn, type TraversalContext } from 'figma-developer-mcp';
import { round, type Size } from '../geometry.ts';
import { linearGradientCss } from './linear-gradient.ts';
import type { RawNode } from './raw-node.ts';

type SimplifiedNode = Parameters<ExtractorFn>[1];
type KnownPaint = Extract<RawNode, { fills: unknown }>['fills'][number];
type ImagePaint = Extract<KnownPaint, { type: 'IMAGE' }>;

// Figma добавляет типы заливок быстрее, чем их описывает REST-спека (VIDEO).
export type RawPaint = KnownPaint | { type: string; visible?: boolean; blendMode?: string };

type Transform = number[][];

export const PAINT_FIELDS = ['fills', 'strokes'] as const;

const LIBRARY_PAINT_TYPES = new Set([
  'SOLID',
  'IMAGE',
  'PATTERN',
  'GRADIENT_LINEAR',
  'GRADIENT_RADIAL',
  'GRADIENT_ANGULAR',
  'GRADIENT_DIAMOND',
]);
const NORMAL_BLEND_MODES = new Set([undefined, 'NORMAL', 'PASS_THROUGH']);
const IMAGE_FITS: Record<string, string> = { FILL: 'cover', FIT: 'contain' };

function isVisible(paint: RawPaint): boolean {
  return paint.visible ?? true;
}

export function isLibraryPaint(paint: RawPaint): paint is KnownPaint {
  return LIBRARY_PAINT_TYPES.has(paint.type);
}

// Линейный градиент библиотека считает без размера ноды.
const EXACT_LIBRARY_PAINT_TYPES = new Set([
  'SOLID',
  'GRADIENT_RADIAL',
  'GRADIENT_ANGULAR',
  'GRADIENT_DIAMOND',
]);

function isExactInLibrary(paint: RawPaint): boolean {
  return EXACT_LIBRARY_PAINT_TYPES.has(paint.type) && NORMAL_BLEND_MODES.has(paint.blendMode);
}

export function hasCropCss(paint: unknown): boolean {
  return typeof paint === 'object' && paint !== null && 'css' in paint;
}

// Цвет и CSS-градиент берём у figma-developer-mcp, прогоняя через неё один слой:
// так формат совпадает с остальным выводом, а формулы градиентов не дублируются.
function formatWithLibrary(paint: KnownPaint): unknown {
  const node = { id: '', name: '', type: 'RECTANGLE', fills: [paint] } as unknown as RawNode;
  const result = {} as SimplifiedNode;
  const globalVars = { styles: {} as Record<string, unknown> };
  visualsExtractor(node, result, { globalVars } as unknown as TraversalContext);
  return (globalVars.styles[result.fills as string] as unknown[])[0];
}

// imageTransform переводит координаты ноды (0..1) в координаты картинки: a и d
// задают видимую долю картинки, tx и ty начало видимой области.
function cropCss([row1 = [], row2 = []]: Transform): string {
  const [a = 1, , tx = 0] = row1;
  const [, d = 1, ty = 0] = row2;
  const position = (offset: number, visible: number) =>
    visible === 1 ? 0 : round((offset / (1 - visible)) * 100);

  return (
    `background-size: ${round(100 / a)}% ${round(100 / d)}%; ` +
    `background-position: ${position(tx, a)}% ${position(ty, d)}%`
  );
}

function isAxisAligned([row1 = [], row2 = []]: Transform): boolean {
  return !row1[1] && !row2[0];
}

function imageFit({
  scaleMode,
  imageTransform,
  scalingFactor,
}: ImagePaint): Record<string, unknown> {
  const fit = IMAGE_FITS[scaleMode];
  if (fit) {
    return { fit };
  }
  if (scaleMode === 'TILE') {
    return { fit: 'tile', ...(scalingFactor === undefined ? {} : { scale: round(scalingFactor) }) };
  }
  const transform = imageTransform ?? [
    [1, 0, 0],
    [0, 1, 0],
  ];
  return isAxisAligned(transform)
    ? { fit: 'crop', css: cropCss(transform) }
    : { fit: 'crop', transform };
}

function imageAdjustments({ opacity, rotation, filters }: ImagePaint): Record<string, unknown> {
  const adjustments: Record<string, unknown> = {};
  if (opacity !== undefined && opacity < 1) {
    adjustments.opacity = round(opacity);
  }
  if (rotation) {
    adjustments.rotate = `${rotation}deg`;
  }
  const nonZero = Object.entries(filters ?? {}).filter(([, value]) => value);
  if (nonZero.length > 0) {
    adjustments.filters = Object.fromEntries(nonZero.map(([key, value]) => [key, round(value)]));
  }
  return adjustments;
}

function formatPaint(paint: RawPaint, size: Size | undefined): unknown {
  const blend = NORMAL_BLEND_MODES.has(paint.blendMode) ? {} : { blendMode: paint.blendMode };
  if (!isLibraryPaint(paint)) {
    return { type: paint.type, ...blend };
  }
  const gradient = paint.type === 'GRADIENT_LINEAR' && size && linearGradientCss(paint, size);
  if (gradient) {
    return { type: paint.type, gradient, ...blend };
  }

  switch (paint.type) {
    case 'SOLID': {
      const color = formatWithLibrary(paint);
      return blend.blendMode ? { color, ...blend } : color;
    }
    case 'IMAGE':
      return {
        type: 'IMAGE',
        imageRef: paint.imageRef,
        ...imageFit(paint),
        ...imageAdjustments(paint),
        ...blend,
      };
    case 'PATTERN': {
      const { sourceNodeId, opacity } = paint;
      return {
        type: 'PATTERN',
        sourceNodeId,
        ...(opacity !== undefined && opacity < 1 ? { opacity: round(opacity) } : {}),
        ...blend,
      };
    }
    default:
      return { ...(formatWithLibrary(paint) as object), ...blend };
  }
}

// undefined означает, что вывод figma-developer-mcp для этих слоёв и так точный.
// Без размера ноды линейный градиент выводится как у библиотеки.
export function formatPaints(
  paints: readonly RawPaint[],
  size: Size | undefined
): unknown[] | undefined {
  const visible = paints.filter(isVisible).reverse();
  return visible.every(isExactInLibrary)
    ? undefined
    : visible.map((paint) => formatPaint(paint, size));
}
