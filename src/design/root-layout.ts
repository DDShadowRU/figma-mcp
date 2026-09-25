import { layoutExtractor, type ExtractorFn, type StyleTypes } from 'figma-developer-mcp';
import { roundSize } from '../geometry.ts';
import { boundingBox } from './raw-node.ts';

type Layout = Extract<StyleTypes, { mode: unknown }>;
type Sizing = NonNullable<Layout['sizing']>['horizontal'];

const fixed = (sizing: Sizing) => (sizing === 'contextual' ? 'fixed' : sizing);

// figma-developer-mcp не выводит размер ноды без родителя, а её фиксированную ось
// называет contextual с размером в designedWidth. Корню нужны те же dimensions, что и детям.
export const rootLayoutExtractor: ExtractorFn = (node, result, context) => {
  layoutExtractor(node, result, context);

  const box = boundingBox(node);
  if (context.parent !== undefined || !box) {
    return;
  }
  const key = result.layout;
  const {
    designedWidth: _width,
    designedHeight: _height,
    sizing,
    ...layout
  } = (typeof key === 'string' ? context.globalVars.styles[key] : { mode: 'none' }) as Layout;
  result.layout = {
    ...layout,
    ...(sizing && {
      sizing: { horizontal: fixed(sizing.horizontal), vertical: fixed(sizing.vertical) },
    }),
    dimensions: roundSize(box),
  };
};
