import { componentExtractor, type ExtractorFn } from 'figma-developer-mcp';
import type { RawNode } from './raw-node.ts';

function collectReferences(node: RawNode, shown: boolean, into: Set<string>): void {
  const visible = shown && node.visible !== false;
  const references =
    'componentPropertyReferences' in node ? node.componentPropertyReferences : undefined;
  if (references?.visible !== undefined) {
    into.add(references.visible);
  }
  // Текст из свойства в скрытом слое на экран не попадает.
  if (references?.characters !== undefined && visible) {
    into.add(references.characters);
  }
  if ('children' in node) {
    for (const child of node.children) {
      collectReferences(child, visible, into);
    }
  }
}

function propertyName(key: string): string {
  const hash = key.indexOf('#');
  return hash === -1 ? key : key.slice(0, hash);
}

// Свойство, на которое не ссылается ни один слой инстанса, Figma хранит, но не рисует:
// например, вариант собран без привязки текста к свойствам набора.
// Такие значения расходятся с экраном и сбивают агента, поэтому их не выводим.
// Сверяем полные ключи Name#id: имя может совпасть со свойством вложенного компонента.
export const componentPropertiesExtractor: ExtractorFn = (node, result, context) => {
  componentExtractor(node, result, context);

  const properties = result.componentProperties;
  if (node.type !== 'INSTANCE' || !properties) {
    return;
  }
  const references = new Set<string>();
  collectReferences(node, true, references);
  const bound = new Set(
    [...references].filter((key) => key in (node.componentProperties ?? {})).map(propertyName)
  );
  for (const name of Object.keys(properties)) {
    if (!bound.has(name)) {
      delete properties[name];
    }
  }
  if (Object.keys(properties).length === 0) {
    delete result.componentProperties;
  }
};
