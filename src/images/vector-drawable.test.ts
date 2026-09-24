import { expect, test } from 'vitest';
import { toVectorDrawable } from './vector-drawable.ts';

test('клип фрейма на группе переносится в clip-path', () => {
  const svg =
    Buffer.from(`<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
<g clip-path="url(#clip0_1_9)"><circle cx="12" cy="12" r="10" fill="#007AFF"/></g>
<defs><clipPath id="clip0_1_9"><rect x="2" y="2" width="10" height="20" fill="white"/></clipPath></defs>
</svg>`);

  const { data, warnings } = toVectorDrawable(svg);

  expect(data.toString('utf8')).toContain('<clip-path android:pathData="M2 2h10v20H2z" />');
  expect(warnings).toBeUndefined();
});

test('картинка-заливка не красится чёрным', () => {
  const svg =
    Buffer.from(`<svg width="80" height="80" viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
<rect width="80" height="80" fill="url(#pattern0_7_21)"/>
<defs><pattern id="pattern0_7_21" patternContentUnits="objectBoundingBox" width="1" height="1"/></defs>
</svg>`);

  const { data, warnings } = toVectorDrawable(svg);

  expect(data.toString('utf8')).not.toContain('android:fillColor');
  expect(warnings).toEqual([
    '<pattern> (image fill) cannot be represented in a VectorDrawable; fill dropped.',
  ]);
});
