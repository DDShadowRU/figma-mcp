import { describe, expect, test } from 'vitest';
import {
  DESIGN_FIXTURES,
  designGoldenPath,
  readDesignFixture,
} from '../../test/support/fixtures.ts';
import { DesignDocument } from './design-document.ts';

describe('golden', () => {
  test.each(DESIGN_FIXTURES)('%s', async (name) => {
    const document = await DesignDocument.fromExport(await readDesignFixture(name));

    await expect(document.render({ depth: document.maxDepth })).toMatchFileSnapshot(
      designGoldenPath(name)
    );
  });
});
