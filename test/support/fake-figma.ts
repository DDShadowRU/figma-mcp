export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface ExportSettings {
  format: 'PNG' | 'JPG' | 'SVG' | 'JSON_REST_V1';
  constraint?: { type: 'SCALE'; value: number };
}

type ExportFn = (settings: ExportSettings) => Promise<unknown>;

interface FakeNode {
  id: string;
  name: string;
  type: string;
  parent: FakeNode | null;
  children?: FakeNode[];
  visible?: boolean;
  width?: number;
  height?: number;
  absoluteBoundingBox?: Rect | null;
  absoluteRenderBounds?: Rect | null;
  exportAsync?: ExportFn;
}

interface NodeProps {
  id: string;
  name?: string;
  type?: string;
  visible?: boolean;
  bounds?: Rect;
  renderBounds?: Rect | null;
  json?: unknown;
  exportAsync?: ExportFn;
}

interface FakeImage {
  bytes: Uint8Array;
  width: number;
  height: number;
}

interface FakeImageHandle {
  getBytesAsync(): Promise<Uint8Array>;
  getSizeAsync(): Promise<{ width: number; height: number }>;
}

export interface FakeFigma {
  getNodeByIdAsync(id: string): Promise<FakeNode | null>;
  getImageByHash(hash: string): FakeImageHandle | null;
  base64Encode(bytes: Uint8Array): string;
}

const DEFAULT_BOUNDS: Rect = { x: 0, y: 0, width: 100, height: 100 };

function pngBytes(width: number, height: number): Uint8Array {
  const data = Buffer.alloc(24);
  data.write('89504e470d0a1a0a0000000d49484452', 'hex');
  data.writeUInt32BE(width, 16);
  data.writeUInt32BE(height, 20);
  return data;
}

function jpgBytes(width: number, height: number): Uint8Array {
  const data = Buffer.alloc(16);
  data.write('ffd8ffc0001108', 'hex');
  data.writeUInt16BE(height, 7);
  data.writeUInt16BE(width, 9);
  return data;
}

function contentSize(node: FakeNode): { width: number; height: number } {
  if (node.type !== 'PAGE') {
    const rect = node.absoluteRenderBounds ?? node.absoluteBoundingBox ?? DEFAULT_BOUNDS;
    return { width: rect.width, height: rect.height };
  }
  const rects = (node.children ?? []).flatMap((child) =>
    child.visible && child.absoluteRenderBounds ? [child.absoluteRenderBounds] : []
  );
  const left = Math.min(...rects.map((rect) => rect.x));
  const top = Math.min(...rects.map((rect) => rect.y));
  const right = Math.max(...rects.map((rect) => rect.x + rect.width));
  const bottom = Math.max(...rects.map((rect) => rect.y + rect.height));
  return { width: right - left, height: bottom - top };
}

function defaultExport(node: FakeNode, json: unknown): ExportFn {
  return async ({ format, constraint }) => {
    if (format === 'JSON_REST_V1') {
      if (json === undefined) {
        throw new Error(`no JSON_REST_V1 fixture for ${node.id}`);
      }
      return json;
    }
    const { width, height } = contentSize(node);
    if (format === 'SVG') {
      return new TextEncoder().encode(`<svg width="${width}" height="${height}"></svg>`);
    }
    const scale = constraint?.value ?? 1;
    const bytes = format === 'PNG' ? pngBytes : jpgBytes;
    return bytes(Math.round(width * scale), Math.round(height * scale));
  };
}

function attach(node: FakeNode, children: FakeNode[]): FakeNode {
  node.children = children;
  for (const child of children) {
    child.parent = node;
  }
  return node;
}

export function frame(props: NodeProps, children: FakeNode[] = []): FakeNode {
  const bounds = props.bounds ?? DEFAULT_BOUNDS;
  const visible = props.visible ?? true;
  const renderBounds = props.renderBounds === undefined && visible ? bounds : props.renderBounds;
  const node: FakeNode = {
    id: props.id,
    name: props.name ?? props.id,
    type: props.type ?? 'FRAME',
    parent: null,
    visible,
    width: bounds.width,
    height: bounds.height,
    absoluteBoundingBox: bounds,
    absoluteRenderBounds: renderBounds ?? null,
  };
  node.exportAsync = props.exportAsync ?? defaultExport(node, props.json);
  return attach(node, children);
}

export function page(
  { id, name = id }: { id: string; name?: string },
  children: FakeNode[] = []
): FakeNode {
  const node: FakeNode = { id, name, type: 'PAGE', parent: null };
  node.exportAsync = defaultExport(node, undefined);
  return attach(node, children);
}

export function fakeFigma(...pages: FakeNode[]): FakeFigma {
  return fakeFigmaWithImages({}, ...pages);
}

export function fakeFigmaWithImages(
  images: Record<string, FakeImage>,
  ...pages: FakeNode[]
): FakeFigma {
  const root = attach({ id: '0:0', name: 'Document', type: 'DOCUMENT', parent: null }, pages);
  const index = new Map<string, FakeNode>();
  const walk = (node: FakeNode) => {
    index.set(node.id, node);
    node.children?.forEach(walk);
  };
  walk(root);

  return {
    getNodeByIdAsync: async (id) => index.get(id) ?? null,
    getImageByHash: (hash) => {
      const image = images[hash];
      return image
        ? {
            getBytesAsync: async () => image.bytes,
            getSizeAsync: async () => ({ width: image.width, height: image.height }),
          }
        : null;
    },
    base64Encode: (bytes) => Buffer.from(bytes).toString('base64'),
  };
}
