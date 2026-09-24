import { expect, test } from 'vitest';
import { optimizeSvg } from './svg-optimizer.ts';

test('сохраняет id, точность матрицы и данные картинки в pattern', () => {
  const image =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==';
  const svg =
    Buffer.from(`<svg width="335" height="166" viewBox="0 0 335 166" fill="none" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">
<rect width="335" height="166" fill="url(#pattern0_1_2)"/>
<defs>
<pattern id="pattern0_1_2" patternContentUnits="objectBoundingBox" width="1" height="1">
<use xlink:href="#image0_1_2" transform="matrix(0.00143236 0 0 0.00289061 0.677145 0.178699)"/>
</pattern>
<image id="image0_1_2" width="100" height="100" xlink:href="${image}"/>
</defs>
</svg>
`);

  const result = optimizeSvg(svg).toString('utf8');

  expect(result).toContain('matrix(.00143236 0 0 .00289061 .677145 .178699)');
  expect(result).toContain('id="pattern0_1_2"');
  expect(result).toContain(`"${image}"`);
});

test('невалидный svg сохраняется как есть', () => {
  const svg = Buffer.from('<svg width="10" height="10"><path d="M0 0"</svg>');

  expect(optimizeSvg(svg)).toBe(svg);
});
