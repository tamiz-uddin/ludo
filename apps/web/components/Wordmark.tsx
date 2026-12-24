import { COLORS } from '@ludo/engine';
import { PLAYER_STYLE } from '../lib/players.ts';

const TILTS = ['-rotate-6', 'rotate-3', '-rotate-2', 'rotate-6'];

/** Four letters, four players: the name as four tiles dealt onto the table. */
export function Wordmark() {
  return (
    <h1>
      <span className="sr-only">Ludo</span>
      <span aria-hidden className="flex gap-1.5 min-[23rem]:gap-2 split:justify-center seated:gap-2.5">
        {COLORS.map((color, i) => {
          const { hex } = PLAYER_STYLE[color];
          return (
            <span
              key={color}
              className="animate-deal"
              style={{ animationDelay: `${i * 80}ms` }}
            >
              <span
                className={`grid size-10 place-items-center rounded-xl text-2xl font-black min-[23rem]:size-12 min-[23rem]:text-3xl seated:size-17 seated:rounded-2xl seated:text-5xl text-white transition-transform duration-300 ease-spring hover:-translate-y-1.5 hover:rotate-0 ${TILTS[i]}`}
                style={{
                  background: `linear-gradient(160deg, color-mix(in srgb, ${hex} 80%, white), ${hex} 50%, color-mix(in srgb, ${hex} 75%, black))`,
                  boxShadow: `inset 0 2px 0 rgb(255 255 255 / 0.45), 0 5px 0 color-mix(in srgb, ${hex} 55%, black), 0 16px 24px -8px rgb(0 0 0 / 0.6)`,
                  textShadow: '0 2px 0 rgb(0 0 0 / 0.25)',
                }}
              >
                {'LUDO'[i]}
              </span>
            </span>
          );
        })}
      </span>
    </h1>
  );
}
