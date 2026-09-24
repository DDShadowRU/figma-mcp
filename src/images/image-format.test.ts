import { expect, test } from 'vitest';
import { IMAGE_FIXTURE_FORMATS, readImageFixture } from '../../test/support/fixtures.ts';
import { readImageSize } from './image-format.ts';

test.each(IMAGE_FIXTURE_FORMATS)('размер реального %s из Figma с учётом тени', async (format) => {
  const data = await readImageFixture(format);
  expect(readImageSize(format, data)).toEqual({ width: 384, height: 217 });
});

test('jpg без SOF-маркера даёт ошибку', () => {
  const data = Buffer.from('ffd8ffe000104a46494600010100000100010000ffd9', 'hex');
  expect(() => readImageSize('jpg', data)).toThrow('jpeg without SOF marker');
});

test('svg без width и height даёт ошибку', () => {
  const data = Buffer.from('<svg viewBox="0 0 10 10"></svg>');
  expect(() => readImageSize('svg', data)).toThrow('svg without width/height attributes');
});
