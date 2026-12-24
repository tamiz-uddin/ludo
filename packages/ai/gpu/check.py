"""Check that ludo.py follows the same rules, and gives the same chances, as the TypeScript code.

    node scripts/cases.ts cases.json
    python gpu/check.py cases.json
"""
import json
import sys

import jax
import jax.numpy as jnp
import numpy as np

from ludo import KINDS, State, chances, die_chances, from_flat, play_roll, side_counts, side_of


COUNTS = ['tokens', 'current', 'sixes', 'since', 'rolls', 'allSixes', 'captures', 'lost']


def stack(k, states):
    column = lambda name: np.array([s[name] for s in states], np.int32)
    rules = np.array([s['rules'] for s in states], bool)
    return State(*[column(name) for name in COUNTS], *rules.T)


def look(k, weights, s):
    counts = side_counts(k, s.tokens)
    rolls = jax.vmap(lambda die: play_roll(k, s, counts, die))(jnp.arange(1, 7))
    return die_chances(k, s, counts), chances(k, weights, s), rolls, side_of(k, s.current)


def differs(expected, state, at):
    """Compare a state from the engine with one of ours."""
    ours = [np.asarray(part)[at] for part in state]
    theirs = [*[expected[name] for name in COUNTS], *expected['rules']]
    return not all(np.array_equal(a, b) for a, b in zip(ours, theirs))


def main(file):
    failed = False
    for name, data in json.load(open(file)).items():
        k, cases = KINDS[name], data['cases']
        weights = from_flat(k, jnp.array(data['weights'], jnp.float32))
        states = stack(k, [c['state'] for c in cases])
        dice, sure, rolls, side = jax.device_get(jax.jit(jax.vmap(lambda s: look(k, weights, s)))(states))
        dice_gap = np.abs(dice - np.array([c['dice'] for c in cases])).max()
        chance_gap = np.abs(sure - np.array([c['chances'] for c in cases])).max()
        wrong, moves, pairs, captures, wins = [], 0, 0, 0, 0
        for i, case in enumerate(cases):
            for d, roll in enumerate(case['rolls']):
                legal = [m['token'] for m in roll.get('moves', [])]
                bad = list(np.flatnonzero(rolls.legal[i, d])) != legal or rolls.can_move[i, d] != bool(legal)
                if not legal: bad = bad or differs(roll['idle'], rolls.idle, (i, d))
                for move in roll.get('moves', []):
                    at, after = (i, d, move['token']), move['after']
                    moves += 1
                    if 'winners' in after:
                        wins += 1
                        bad = bad or not rolls.won[at] or list(side[i]) != after['winners']
                        continue
                    bad = bad or rolls.won[at] or differs(after, rolls.after, at)
                    change = np.array(after['tokens']) - np.array(case['state']['tokens'])
                    pairs += (change > 0).sum() > 1
                    captures += (change < 0).any()
                if bad: wrong.append((i, d + 1))
        print(f'{name}: {len(cases)} positions, {moves} moves ({pairs} by pairs, {captures} captures, {wins} wins), '
              f'{len(wrong)} rolls differ, largest gap in dice {dice_gap:.1e} and in chances {chance_gap:.1e}')
        for i, die in wrong[:3]: print('  differs with a', die, cases[i]['state'], cases[i]['rolls'][die - 1])
        failed = failed or bool(wrong) or dice_gap > 1e-5 or chance_gap > 1e-4
    if failed: sys.exit('The two do not match')
    print('Everything matches')


if __name__ == '__main__': main(sys.argv[1])
