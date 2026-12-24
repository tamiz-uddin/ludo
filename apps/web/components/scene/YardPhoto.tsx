import type { Color } from '@ludo/engine';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { MathUtils, SRGBColorSpace, TextureLoader } from 'three';
import type { Mesh, MeshLambertMaterial, Texture } from 'three';
import { PLAYER_STYLE } from '../../lib/players.ts';
import { starFor } from '../../lib/stars.ts';
import { DEFAULT_GENDERS, selectLayout, useGame } from '../../lib/store.ts';
import { TOP } from './Board.tsx';
import { PHOTO_SIZE } from './boardPicture.ts';
import { emit } from './events.ts';
import { MAX_DELTA, easeOut, timing } from './motion.ts';

const FADE_SECONDS = 0.9;

const loader = new TextureLoader();
const loading = new Map<string, Promise<Texture>>();

/** Load a photo once and reuse it. */
function load(file: string): Promise<Texture> {
  let texture = loading.get(file);
  if (!texture) {
    texture = loader.loadAsync(`/board/${file}`).then((loaded) => {
      loaded.colorSpace = SRGBColorSpace;
      loaded.anisotropy = 8;
      return loaded;
    });
    // Try again next time if this fails.
    texture.catch(() => loading.delete(file));
    loading.set(file, texture);
  }
  return texture;
}

/** The photo in a player's yard. When it changes, the new one settles over the old one. */
export function YardPhoto({ color }: { color: Color }) {
  const invalidate = useThree((s) => s.invalidate);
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
      const replacing = above.map !== null && above.map !== texture;
      below.map = above.map;
      above.map = texture;
      below.needsUpdate = above.needsUpdate = true;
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
    load(file).then(show, () => {});
    return () => {
      current = false;
    };
  }, [file, color, invalidate]);

  // Have the next one ready, so it appears at once.
  useEffect(() => {
    if (playing) load(upcoming).catch(() => {});
  }, [playing, upcoming]);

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

  const [x, z] = useGame(selectLayout).yardCentre(color);
  return (
    <group position={[x, TOP, z]} rotation-x={-Math.PI / 2}>
      <mesh ref={old} position-z={0.004} visible={false} receiveShadow>
        <planeGeometry args={[PHOTO_SIZE, PHOTO_SIZE]} />
        <meshLambertMaterial />
      </mesh>
      {/* First of the see-through things, or it would cover the rings and ripples behind its centre. */}
      <mesh ref={top} position-z={0.008} renderOrder={-1} visible={false} receiveShadow>
        <planeGeometry args={[PHOTO_SIZE, PHOTO_SIZE]} />
        <meshLambertMaterial transparent />
      </mesh>
    </group>
  );
}
