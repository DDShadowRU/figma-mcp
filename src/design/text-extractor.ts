import { textExtractor, type ExtractorFn } from 'figma-developer-mcp';
import type { RawNode } from './raw-node.ts';
import type { StyleRegistry } from './style-registry.ts';

// Auto в Figma это line-height: normal, а figma-developer-mcp его выбрасывает,
// и агент подставляет чужой интервал.
function hasAutoLineHeight(node: RawNode): boolean {
  return node.type === 'TEXT' && node.style.lineHeightUnit === 'INTRINSIC_%';
}

export function createTextExtractor(styles: StyleRegistry): ExtractorFn {
  return (node, result, context) => {
    textExtractor(node, result, context);

    const key = result.textStyle;
    if (typeof key === 'string' && hasAutoLineHeight(node)) {
      const style = context.globalVars.styles[key] as object;
      result.textStyle = styles.replace(node, context, 'textStyle', {
        ...style,
        lineHeight: 'normal',
      });
    }
  };
}
