"""Teach the expert bot on a GPU, by letting it play itself in thousands of games at once.

    python gpu/train.py <weights file> [solo|team|six] [--minutes 20] [--fresh]

Continues from the file if it exists, unless told to start afresh, and writes the result to it in the
same format as scripts/train.ts. Needs JAX, which Google Colab has. Run check.py first.
"""
import argparse
import os
import time
from functools import partial

import jax
import jax.numpy as jnp
import numpy as np

from ludo import (KINDS, chances, from_flat, log_chances, play_turn, random_game, random_weights, to_flat,
                  usual_game)

LAMBDA = 0.8
B1, B2 = 0.9, 0.999


def learn(k, steps, batch, w, slow, adam, games, key, rate, count):
    """Play every game on for some rolls, then learn from them in batches."""
    size = games.current.shape[0]
    key, a, b, c = jax.random.split(key, 4)
    # Making new games is slow, so make one for each and share them out. Few end in so many rolls.
    fresh = jax.vmap(partial(random_game, k))(jax.random.split(c, size))

    def turn(games, now):
        i, key = now
        step = jax.vmap(partial(play_turn, k, w))(games, jax.random.split(key, size))
        pick = lambda new, old: jnp.where(step.won.reshape(-1, *[1] * (old.ndim - 1)), jnp.roll(new, i, 0), old)
        return jax.tree.map(pick, fresh, step.state), (games, step.won, step.result)

    games, (seen, won, result) = jax.lax.scan(turn, games, (jnp.arange(steps), jax.random.split(a, steps)))
    expect = jax.vmap(partial(chances, k, w))
    expected = jax.lax.map(expect, seen)

    # Work back from the results, blending them with what the network expected along the way.
    def back(carry, now):
        target, following = carry
        won, result, expected = now
        target = jnp.where(won[:, None], result, LAMBDA * target + (1 - LAMBDA) * following)
        return (target, expected), target

    last = expect(games)
    _, targets = jax.lax.scan(back, (last, last), (won, result, expected), reverse=True)

    order = jax.random.permutation(b, targets.shape[0] * targets.shape[1]).reshape(-1, batch)
    flat = jax.tree.map(lambda x: x.reshape(-1, *x.shape[2:]), (seen, targets))

    def loss(w, states, targets):
        logs = jax.vmap(partial(log_chances, k, w))(states)
        return -(targets * jnp.where(targets > 0, logs, 0)).sum(1).mean()

    def update(carry, rows):
        w, slow, (m, v), count = carry
        count += 1
        cost, grads = jax.value_and_grad(loss)(w, *jax.tree.map(lambda x: x[rows], flat))
        m = jax.tree.map(lambda m, g: B1 * m + (1 - B1) * g, m, grads)
        v = jax.tree.map(lambda v, g: B2 * v + (1 - B2) * g * g, v, grads)
        w = jax.tree.map(lambda w, m, v: w - rate * (m / (1 - B1 ** count)) / (jnp.sqrt(v / (1 - B2 ** count)) + 1e-8),
                         w, m, v)
        # A slow average of the weights is steadier than the latest ones.
        slow = jax.tree.map(lambda s, w: s + 0.001 * (w - s), slow, w)
        return (w, slow, (m, v), count), cost

    (w, slow, adam, count), costs = jax.lax.scan(update, (w, slow, adam, count), order)
    return w, slow, adam, games, key, count, costs.mean(), won.sum()


def match(k, a, b, seats, size, key):
    """Win rate of weights `a` against `b` with the usual rules, taking every other seat. Half is even."""
    both = jax.tree.map(lambda x, y: jnp.stack([x, y]), a, b)
    taken = jnp.asarray(seats)
    # Who has the first of every two seats, and who starts, so neither gains from it.
    swap = jnp.arange(size) % 2
    order = jnp.cumsum(taken) - 1
    starts = jnp.flatnonzero(taken, size=len(seats))[(jnp.arange(size) // 2) % int(np.sum(seats))]
    games = jax.vmap(lambda first: usual_game(k, taken, first))(starts)

    def turn(carry):
        games, over, wins, key = carry
        key, now = jax.random.split(key)
        who = (order[games.current] + swap) % 2
        step = jax.vmap(lambda s, who, key: play_turn(k, jax.tree.map(lambda x: x[who], both), s, key))(
            games, who, jax.random.split(now, size))
        wins += (step.won & ~over & (who == 0)).sum()
        over = over | step.won
        games = jax.tree.map(lambda new, old: jnp.where(over.reshape(-1, *[1] * (old.ndim - 1)), old, new),
                             step.state, games)
        return games, over, wins, key

    *_, wins, _ = jax.lax.while_loop(lambda c: ~c[1].all(), turn, (games, jnp.zeros(size, bool), jnp.array(0), key))
    return wins / size


def matches(k):
    if k.teams: return {'teams': (1, 1, 1, 1)}
    if k.seats == 6: return {'6 players': (1,) * 6}
    return {'2 players': (1, 0, 1, 0), '4 players': (1, 1, 1, 1)}


def main():
    ask = argparse.ArgumentParser()
    ask.add_argument('file')
    ask.add_argument('kind', nargs='?', default='solo', choices=KINDS)
    ask.add_argument('--minutes', type=float, default=20)
    ask.add_argument('--fresh', action='store_true', help='start from random weights')
    ask.add_argument('--against', help='weights to measure against, instead of those at the start')
    ask.add_argument('--games', type=int, default=8192)
    ask.add_argument('--steps', type=int, default=32)
    ask.add_argument('--batch', type=int, default=8192)
    ask.add_argument('--rate', type=float, default=1e-3)
    ask.add_argument('--last-rate', type=float, default=3e-5)
    ask.add_argument('--seed', type=int, default=int(time.time()))
    args = ask.parse_args()
    k = KINDS[args.kind]
    print('On', jax.devices()[0].device_kind, flush=True)

    read = lambda file: from_flat(k, jnp.asarray(np.fromfile(file, np.float32)))
    key, a, b = jax.random.split(jax.random.key(args.seed), 3)
    w = random_weights(k, a) if args.fresh or not os.path.exists(args.file) else read(args.file)
    old = read(args.against) if args.against else w
    slow, adam, count = w, (jax.tree.map(jnp.zeros_like, w),) * 2, jnp.array(0.0)
    games = jax.vmap(partial(random_game, k))(jax.random.split(b, args.games))
    run = jax.jit(partial(learn, k, args.steps, args.batch))
    compare = jax.jit(lambda a, b, seats, size, key: match(k, a, b, seats, size, key), static_argnums=(2, 3))

    def report(done, played, finished, cost, took, size):
        nonlocal key
        results = []
        for name, seats in matches(k).items():
            key, now = jax.random.split(key)
            results.append(f'{name} {100 * float(compare(slow, old, seats, size, now)):.1f}%')
        print(f'{100 * done:.0f}%: {finished} games, {played / 1e6:.0f}M positions, {played / max(took, 1) / 1e3:.0f}k/s, '
              f'loss {cost:.4f}, against the old one: {", ".join(results)}', flush=True)

    # Compile before the clock starts.
    w, slow, adam, games, key, count, cost, won = jax.block_until_ready(run(w, slow, adam, games, key, 0.0, count))
    took, played, finished, reports = 0.0, 0, 0, 0
    while took < args.minutes * 60:
        started = time.perf_counter()
        rate = args.rate * (args.last_rate / args.rate) ** (took / (args.minutes * 60))
        w, slow, adam, games, key, count, cost, won = run(w, slow, adam, games, key, rate, count)
        finished += int(won)
        took += time.perf_counter() - started
        played += args.games * args.steps
        done = min(took / (args.minutes * 60), 1)
        if done * 4 >= reports + 1:
            reports += 1
            report(done, played, finished, float(cost), took, 4096 if done < 1 else 16384)
    result = to_flat(slow)
    if not np.isfinite(result).all(): raise SystemExit('Training went wrong, so nothing was saved')
    result.tofile(args.file)


if __name__ == '__main__': main()
