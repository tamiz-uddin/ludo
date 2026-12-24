import { Color, Float32BufferAttribute } from 'three';
import type { BufferGeometry } from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Give a shape one colour, stored in its points so shapes can be joined. Metal parts are marked by
 * where they point on the `finish` texture, so one material can show both.
 */
export function tinted(geometry: BufferGeometry, hex: string, metal = false): BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  const { r, g, b } = new Color(hex);
  const count = flat.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colors.set([r, g, b], i * 3);
  flat.setAttribute('color', new Float32BufferAttribute(colors, 3));
  const finish = new Float32Array(count * 2).fill(metal ? 0.75 : 0.25);
  flat.setAttribute('uv', new Float32BufferAttribute(finish, 2));
  return flat;
}

/**
 * Join shapes into one, so the graphics card draws them in a single step. Points that triangles
 * share are stored once, which leaves far fewer to work out in each frame.
 */
export function joined(parts: BufferGeometry[]): BufferGeometry {
  return mergeVertices(mergeGeometries(parts));
}
