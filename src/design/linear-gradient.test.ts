import { expect, test } from 'vitest';
import { linearGradientCss } from './linear-gradient.ts';

const RED = { r: 1, g: 0, b: 0, a: 1 };
const BLUE = { r: 0, g: 0, b: 1, a: 1 };

test.each([
  {
    case: 'угол по диагонали учитывает пропорции ноды',
    size: { width: 891, height: 91 },
    handles: [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
      { x: 1, y: -1 },
    ],
    css: 'linear-gradient(174.2deg, rgba(255, 0, 0, 1) 0%, rgba(0, 0, 255, 1) 100%)',
  },
  {
    case: 'стопы за краем заменяются цветом на краю',
    size: { width: 100, height: 100 },
    handles: [
      { x: -0.5, y: 0.5 },
      { x: 1.5, y: 0.5 },
      { x: -0.5, y: 1 },
    ],
    css: 'linear-gradient(90deg, rgba(191, 0, 64, 1) 0%, rgba(64, 0, 191, 1) 100%)',
  },
])('$case', ({ size, handles, css }) => {
  const paint = {
    gradientHandlePositions: handles,
    gradientStops: [
      { position: 0, color: RED },
      { position: 1, color: BLUE },
    ],
  };

  expect(linearGradientCss(paint, size)).toBe(css);
});
