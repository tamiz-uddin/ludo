import { Color, Float32BufferAttribute } from 'three';
import type { BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Give a shape one colour, stored in its points so shapes can be joined. */
export function tinted(geometry: BufferGeometry, hex: string): BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  flat.deleteAttribute('uv');
  const { r, g, b } = new Color(hex);
  const count = flat.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colors.set([r, g, b], i * 3);
  flat.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return flat;
}

/** Join shapes into one, so the graphics card draws them in a single step. */
export function joined(parts: BufferGeometry[]): BufferGeometry {
  return mergeGeometries(parts);
}
