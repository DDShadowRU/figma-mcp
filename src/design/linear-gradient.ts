import { round, type Size } from '../geometry.ts';

interface Vector {
  x: number;
  y: number;
}

interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

interface ColorStop {
  position: number;
  color: Rgba;
}

export interface LinearGradientPaint {
  gradientHandlePositions?: Vector[];
  gradientStops: ColorStop[];
  opacity?: number;
}

const EPSILON = 1e-9;

const sub = (a: Vector, b: Vector): Vector => ({ x: a.x - b.x, y: a.y - b.y });
const cross = (a: Vector, b: Vector): number => a.x * b.y - a.y * b.x;
const round1 = (value: number): number => Math.round(value * 10) / 10 || 0;

// Формат цвета как у figma-developer-mcp, чтобы стопы не отличались от остальных цветов.
function rgba({ r, g, b, a }: Rgba, opacity: number): string {
  const channel = (value: number) => Math.round(value * 255);
  return `rgba(${channel(r)}, ${channel(g)}, ${channel(b)}, ${round(opacity * a)})`;
}

function colorAt(stops: ColorStop[], position: number): Rgba {
  const after = stops.findIndex((stop) => stop.position >= position);
  if (after === -1) {
    return stops.at(-1)!.color;
  }
  if (after === 0) {
    return stops[0]!.color;
  }
  const { position: p0, color: c0 } = stops[after - 1]!;
  const { position: p1, color: c1 } = stops[after]!;
  const k = (position - p0) / (p1 - p0);
  const mix = (from: number, to: number) => from + (to - from) * k;
  return { r: mix(c0.r, c1.r), g: mix(c0.g, c1.g), b: mix(c0.b, c1.b), a: mix(c0.a, c1.a) };
}

// Стопы за пределами ноды не видны, на краю виден цвет, интерполированный между ними.
function visibleStops(stops: ColorStop[]): ColorStop[] {
  const inside = stops.filter(({ position }) => position >= 0 && position <= 1);
  if (stops[0]!.position < 0) {
    inside.unshift({ position: 0, color: colorAt(stops, 0) });
  }
  if (stops.at(-1)!.position > 1) {
    inside.push({ position: 1, color: colorAt(stops, 1) });
  }
  if (inside.length === 1) {
    inside.push({ position: 1, color: inside[0]!.color });
  }
  return inside;
}

// figma-developer-mcp считает угол в координатах 0..1 без учёта пропорций ноды
// и прижимает стопы за краем к 0% и 100%, сохраняя их цвет.
// Ручки градиента заданы в координатах ноды 0..1: первая это t=0, вторая t=1,
// третья задаёт направление линий одного цвета. Градиент аффинный, поэтому t
// линеен и в пикселях, а 0% и 100% в CSS проходят через углы с крайними t.
export function linearGradientCss(paint: LinearGradientPaint, size: Size): string | undefined {
  const [h0, h1, h2] = paint.gradientHandlePositions ?? [];
  if (!h0 || !h1 || !h2 || paint.gradientStops.length === 0) {
    return undefined;
  }

  const { width, height } = size;
  const toPx = ({ x, y }: Vector): Vector => ({ x: x * width, y: y * height });
  const origin = toPx(h0);
  const along = sub(toPx(h1), origin);
  const across = sub(toPx(h2), origin);
  const det = cross(along, across);
  if (Math.abs(det) < EPSILON) {
    return undefined;
  }

  const tAt = (point: Vector) => cross(sub(point, origin), across) / det;
  const corners = [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: 0, y: height },
    { x: width, y: height },
  ].map(tAt);
  const from = Math.min(...corners);
  const span = Math.max(...corners) - from;
  if (span < EPSILON) {
    return undefined;
  }

  const normal = { x: across.y / det, y: -across.x / det };
  const angle = (Math.atan2(normal.x, -normal.y) * 180) / Math.PI;
  const stops = [...paint.gradientStops]
    .sort((a, b) => a.position - b.position)
    .map(({ position, color }) => ({ position: (position - from) / span, color }));
  const opacity = paint.opacity ?? 1;
  const list = visibleStops(stops)
    .map(({ position, color }) => `${rgba(color, opacity)} ${round1(position * 100)}%`)
    .join(', ');

  return `linear-gradient(${round1((angle + 360) % 360)}deg, ${list})`;
}
