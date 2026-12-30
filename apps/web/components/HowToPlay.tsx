'use client';

import { useState } from 'react';
import { HomeButton } from './HomeButton.tsx';
import { Modal } from './Modal.tsx';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-4 first:mt-0">
      <h3 className="font-bold text-brass">{title}</h3>
      <div className="mt-1 space-y-1.5 text-sm leading-relaxed text-cream/90">{children}</div>
    </section>
  );
}

/** The rules in half a minute, plus the controls. */
export function HowToPlayContent() {
  return (
    <div>
      <Section title="The 30-second rules">
        <p>
          Roll a six to bring a token out of your yard, then race it around the board and up your
          home column. The first player to bring all their tokens home wins.
        </p>
        <p>
          Landing on an opponent sends their token back to their yard, and each capture puts a new
          star photo in yours. Rolling a six, capturing, or getting a token home gives you another
          roll. Starred squares and the start squares are safe: nobody can be captured there.
        </p>
        <p>
          The last step home needs an exact roll. Three sixes in a row lose the turn, unless that
          rule is off.
        </p>
      </Section>
      <Section title="Modes">
        <p>
          <strong>Classic</strong> is the game above. In <strong>Master</strong>, your home column
          stays shut until you capture a token; until then, your tokens go round again.{' '}
          <strong>Quick</strong> is Master with half of your tokens already out, and the first
          token home wins.
        </p>
      </Section>
      <Section title="Pairs">
        <p>
          With pairs on, two of your tokens on one square move together by half of an even roll.
          No opponent can pass them, and only another pair can capture them. A lone token that
          lands on an opponent&rsquo;s pair is stuck there until the pair moves on, but if a second
          one joins it, they make a pair and capture. Pairs split up
          again on a safe square or in the home column.
        </p>
      </Section>
      <Section title="Lively dice">
        <p>
          Lively dice are not even. A number that captures comes up about 30% of the time instead
          of 17%, and more when you are behind. A six is likelier after a long wait. The same rule
          applies to everyone, bots included. In a room you create, turn lively dice off for even
          dice. Match statistics show your current chance of a six.
        </p>
      </Section>
      <Section title="Keyboard">
        <p>
          Press <kbd className="font-semibold">R</kbd> or <kbd className="font-semibold">Space</kbd>{' '}
          to roll, and <kbd className="font-semibold">1</kbd>–
          <kbd className="font-semibold">4</kbd> to move that token. Shortcuts pause while you are
          typing or a dialog is open.
        </p>
      </Section>
      <Section title="Camera">
        <p>
          Drag the board to turn and tilt it. Pinch, or use the mouse wheel, to zoom; twist with
          two fingers to turn. The board stays the way you turn it, and zooms back out by itself.
        </p>
      </Section>
    </div>
  );
}

/**
 * Opens the how-to-play dialog. `icon` matches the other home-screen buttons;
 * `row` is a full-width menu item.
 */
export function HowToPlay({ variant = 'icon' }: { variant?: 'icon' | 'row' }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {variant === 'icon' ? (
        <HomeButton label="How to play" onClick={() => setOpen(true)}>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M9.8 9.2a2.3 2.3 0 1 1 3.4 2c-.7.3-1.2.8-1.2 1.8" />
          <path d="M12 16.8h.01" />
        </HomeButton>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="key-quiet min-h-11 w-full px-3 py-2.5"
        >
          How to play
        </button>
      )}
      {open && (
        <Modal title="How to play" onClose={() => setOpen(false)}>
          <HowToPlayContent />
        </Modal>
      )}
    </>
  );
}
