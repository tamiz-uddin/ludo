import type { Color } from '@ludo/engine';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { DataTexture, MathUtils, SRGBColorSpace, Texture } from 'three';
import type { Mesh, MeshLambertMaterial } from 'three';
import { PLAYER_STYLE } from '../../lib/players.ts';
import { starFor } from '../../lib/stars.ts';
import { DEFAULT_GENDERS, selectLayout, useGame } from '../../lib/store.ts';
import { TOP } from './Board.tsx';
import { emit } from './events.ts';
import { MAX_DELTA, easeOut, timing } from './motion.ts';

const FADE_SECONDS = 0.9;

/** Enough for each yard's old, current and next photo. A long game shows over a hundred. */
const KEPT_PER_YARD = 3;
/** Photos in the order they were last asked for. */
const photos = new Map<string, Promise<Texture>>();

/** Stands in until a photo arrives, so the graphics card can get ready for one. */
const BLANK = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
BLANK.colorSpace = SRGBColorSpace;
BLANK.needsUpdate = true;

/** Unpacked away from the main thread, so a new photo does not interrupt the animation. */
async function fetchPhoto(file: string): Promise<Texture> {
  const response = await fetch(`/board/${file}`);
  if (!response.ok) throw new Error(`No photo at ${file}`);
  const texture = new Texture(await createImageBitmap(await response.blob()));
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  // Pictures unpacked this way cannot be turned over on the way in, so read them upside down.
  texture.flipY = false;
  texture.repeat.y = -1;
  texture.offset.y = 1;
  texture.needsUpdate = true;
  return texture;
}

/** Load a photo once and reuse it while it is one of the latest. */
function load(file: string, yards: number): Promise<Texture> {
  const photo = photos.get(file) ?? fetchPhoto(file);
  photos.delete(file);
  photos.set(file, photo);
  // Try again next time if this fails.
  photo.catch(() => photos.get(file) === photo && photos.delete(file));
  for (const [oldest, texture] of photos) {
    if (photos.size <= KEPT_PER_YARD * yards) break;
    photos.delete(oldest);
    void texture.then((t) => t.dispose()).catch(() => {});
  }
  return photo;
}

/** The photo in a player's yard. When it changes, the new one settles over the old one. */
export function YardPhoto({ color }: { color: Color }) {
  const invalidate = useThree((s) => s.invalidate);
  const { board, photo, yardCentre } = useGame(selectLayout);
  const yards = board.size;
  const playing = useGame((s) => s.game?.players.includes(color) ?? false);
  const gender = useGame((s) => (playing ? s.genders : DEFAULT_GENDERS)[color]);
  const captures = useGame((s) => s.game?.captures[color] ?? 0);
  const deal = useGame((s) => s.deal);
  const { file } = starFor(color, gender, captures, deal);
  const upcoming = starFor(color, gender, captures + 1, deal).file;

  const old = useRef<Mesh>(null);
  const top = useRef<Mesh>(null);
  const age = useRef(FADE_SECONDS);

  useEffect(() => {
    let current = true;
    const show = (texture: Texture) => {
      if (!current || !old.current || !top.current) return;
      const below = old.current.material as MeshLambertMaterial;
      const above = top.current.material as MeshLambertMaterial;
      const replacing = above.map !== BLANK && above.map !== texture;
      below.map = above.map;
      above.map = texture;
      top.current.visible = true;
      age.current = replacing && timing().hop > 0 ? 0 : FADE_SECONDS;
      if (replacing) {
        const at = selectLayout(useGame.getState()).yardCentre(color);
        const hexes = ['#ffd978', '#fff4d0', PLAYER_STYLE[color].hex];
        emit({ kind: 'burst', at, hexes, count: 40, power: 3 });
        emit({ kind: 'ripple', at, hex: '#ffd978', size: 5 });
      }
      invalidate();
    };
    // Without its photo, a yard is plain and the game goes on.
    load(file, yards).then(show, () => {});
    return () => {
      current = false;
    };
  }, [file, color, yards, invalidate]);

  // Have the next one ready, so it appears at once.
  useEffect(() => {
    if (playing) load(upcoming, yards).catch(() => {});
  }, [playing, upcoming, yards]);

  useFrame((_, frameDelta) => {
    if (!old.current || !top.current?.visible) return;
    const fading = age.current < FADE_SECONDS;
    if (fading) {
      age.current += Math.min(frameDelta, MAX_DELTA);
      invalidate();
    }
    const t = easeOut(Math.min(age.current / FADE_SECONDS, 1));
    (top.current.material as MeshLambertMaterial).opacity = t;
    top.current.scale.setScalar(MathUtils.lerp(0.82, 1, t));
    old.current.visible = t < 1;
  });

  const [x, z] = yardCentre(color);
  const shape = photo.round ? (
    <circleGeometry args={[photo.size / 2, 64]} />
  ) : (
    <planeGeometry args={[photo.size, photo.size]} />
  );
  return (
    <group position={[x, TOP, z]} rotation-x={-Math.PI / 2}>
      <mesh ref={old} position-z={0.004} visible={false} receiveShadow>
        {shape}
        <meshLambertMaterial map={BLANK} />
      </mesh>
      {/* First of the see-through things, or it would cover the rings and ripples behind its centre. */}
      <mesh ref={top} position-z={0.008} renderOrder={-1} visible={false} receiveShadow>
        {shape}
        <meshLambertMaterial map={BLANK} transparent />
      </mesh>
    </group>
  );
}
