import type { ElementBody } from './design-document.ts';

const FIELD_ORDER = [
  'layout',
  'fills',
  'strokes',
  'strokeWeight',
  'strokeWeights',
  'strokeAlign',
  'strokeDashes',
  'effects',
  'opacity',
  'borderRadius',
  'styles',
  'componentId',
  'componentProperties',
  'componentPropertyReferences',
  'textStyle',
  'boldWeight',
  'text',
] as const satisfies readonly (keyof ElementBody)[];

const STRUCTURAL_FIELDS = new Set(['id', 'name', 'type', 'template', 'children']);
const QUOTED_FIELDS = new Set(['name', 'text', 'description']);
export function maybeQuote(value: string): string {
  return /[\s"=]/.test(value) ? JSON.stringify(value) : value;
}

function renderValue(key: string, value: unknown): string {
  if (typeof value === 'string') {
    return QUOTED_FIELDS.has(key) ? JSON.stringify(value) : maybeQuote(value);
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return JSON.stringify(value);
}

export function orderedKeys(fields: object): string[] {
  const rest = Object.keys(fields).filter(
    (key) => !STRUCTURAL_FIELDS.has(key) && !(FIELD_ORDER as readonly string[]).includes(key)
  );
  return [...FIELD_ORDER, ...rest];
}

export function renderFields(
  fields: object,
  keys: readonly string[] = Object.keys(fields)
): string[] {
  const values = fields as Record<string, unknown>;
  const parts: string[] = [];
  for (const key of keys) {
    const value = values[key];
    if (value !== undefined) {
      parts.push(`${key}=${renderValue(key, value)}`);
    }
  }
  return parts;
}
