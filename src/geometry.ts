export interface Size {
  width: number;
  height: number;
}

export function round(value: number): number {
  return Math.round(value * 100) / 100;
}

export function roundSize({ width, height }: Size): Size {
  return { width: round(width), height: round(height) };
}
