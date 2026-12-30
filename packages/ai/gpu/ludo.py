"""The rules of the game and the expert's network, for playing thousands of games at once on a GPU.

This repeats packages/engine and src/network.ts in JAX. `check.py` compares the two, so run it after
any change to the rules there or here. Everything is written for one game, to be used with `jax.vmap`.

Only the classic rules are here. The master and quick modes (captureToGoHome, headStart and oneHomeWins
in types.ts) are not, since no expert has been trained for them.

A state here is always waiting for a roll, and nobody has won yet. That is all training needs.
"""
from typing import NamedTuple

import jax
import jax.numpy as jnp
import numpy as np

TOKENS = 4
YARD = -1
NONE = -2  # A seat or token that is not in the game.
MAX_DIE_PROBABILITY = 0.45  # No face of the lively die is likelier than this. See dice.ts.
HIDDEN, HIDDEN_2 = 64, 32


class Kind(NamedTuple):
    """What a set of weights is for. The order of seats is the board's order of colours."""
    seats: int
    teams: bool

    @property
    def ring(self): return self.seats * 13
    @property
    def last(self): return self.ring - 2
    @property
    def home(self): return self.ring + 4
    @property
    def places(self): return self.home + 2
    @property
    def seat_inputs(self): return self.places * 2 + 9
    @property
    def rules(self): return 7 if self.seats == 6 else 6
    @property
    def inputs(self): return self.seat_inputs * self.seats + self.rules
    @property
    def size(self): return self.inputs * HIDDEN + HIDDEN + HIDDEN * HIDDEN_2 + HIDDEN_2 * 2


KINDS = {'solo': Kind(4, False), 'team': Kind(4, True), 'six': Kind(6, False)}


class State(NamedTuple):
    tokens: jax.Array  # [seats, 4] progress, YARD or NONE
    current: jax.Array
    sixes: jax.Array  # in a row, this turn
    since: jax.Array  # [seats] rolls since the last six
    rolls: jax.Array  # [seats], as are the next three
    all_sixes: jax.Array
    captures: jax.Array
    lost: jax.Array
    blocks: jax.Array
    forfeit: jax.Array
    capture_bonus: jax.Array
    home_bonus: jax.Array
    lively: jax.Array


def playing(s: State): return s.tokens[:, 0] != NONE


def safe_squares(k: Kind):
    """With one more at the end, for anything not on the ring."""
    square = np.arange(k.ring + 1)
    return jnp.asarray(np.isin(square % 13, (0, 8)) | (square == k.ring))


def square_of(k: Kind, seat, progress):
    on_ring = (progress >= 0) & (progress <= k.last)
    return jnp.where(on_ring, (seat * 13 + progress) % k.ring, k.ring)


def squares(k: Kind, tokens): return square_of(k, jnp.arange(k.seats)[:, None], tokens)


def side_of(k: Kind, seat):
    """[seats] who wins together with this seat, itself included."""
    seats = jnp.arange(k.seats)
    return (seats % 2 == seat % 2) if k.teams else (seats == seat)


def per_side(k: Kind, values): return values + jnp.roll(values, 2, axis=0) if k.teams else values


def per_player(k: Kind, values): return per_side(k, values) / (2 if k.teams else 1)


def side_counts(k: Kind, tokens):
    """[seats, ring + 1] how many tokens each seat's side has on each square."""
    at = squares(k, tokens)[:, :, None] == jnp.arange(k.ring + 1)
    return per_side(k, at.sum(1)).at[:, k.ring].set(0)


def finished(k: Kind, tokens):
    return (tokens[:, 0] != NONE) & ((tokens == k.home) | (tokens == NONE)).all(1)


def mover(k: Kind, s: State):
    if not k.teams: return s.current
    return jnp.where(finished(k, s.tokens)[s.current], (s.current + 2) % 4, s.current)


class Moves(NamedTuple):
    """One for each token of the player who moves."""
    legal: jax.Array
    to: jax.Array
    moved: jax.Array  # [4, 4] which tokens go along
    captured: jax.Array  # [4, seats, 4]


def legal_moves(k: Kind, s: State, counts, die) -> Moves:
    safe = safe_squares(k)
    me = mover(k, s)
    mine = side_of(k, me)
    start = s.tokens[me]
    at = square_of(k, me, start)
    pair_at = (~mine[:, None] & (counts >= 2)).any(0) & ~safe

    # Which tokens are locked together: the first with the second here, and the third with the fourth.
    same = start[:, None] == start[None, :]
    order = jnp.tril(same, -1).sum(1)
    partner = same & (order[None, :] == (order ^ 1)[:, None])
    paired = s.blocks & ~safe[at] & partner.any(1)

    steps = jnp.where(paired, die // 2, die)
    to = jnp.where(start == YARD, 0, start + steps)
    target = square_of(k, me, to)

    between = start[:, None] + jnp.arange(1, 6)
    passes = (pair_at[square_of(k, me, between)] & (between < to[:, None])).any(1)
    held = pair_at[at] & (counts[me][at] < 2)
    blocked = jnp.where(s.blocks, passes | held, pair_at[target])

    legal = (start != NONE) & ((start != YARD) | (die == 6)) & ~(paired & (die % 2 == 1)) & (to <= k.home) & ~blocked

    there = ~mine[None, :, None] & (squares(k, s.tokens)[None] == target[:, None, None]) & ~safe[target][:, None, None]
    # Landing together makes a pair, and so does joining another token of your side.
    makes_pair = paired | (counts[me][target] > 0)
    spared = ~makes_pair[:, None] & (counts[:, target].T >= 2)
    captured = there & ~spared[:, :, None]
    return Moves(legal, to, jnp.eye(TOKENS, dtype=bool) | (partner & paired[:, None]), captured)


def die_chances(k: Kind, s: State, counts):
    """The chance of each roll. See packages/engine/src/dice.ts for what the numbers mean."""
    others = playing(s) & ~side_of(k, s.current) & ~finished(k, s.tokens)
    steps = per_player(k, jnp.maximum(s.tokens, 0).sum(1))
    lead = jnp.where(others, steps, -jnp.inf).max() - steps[s.current]
    behind = jnp.clip(lead / (2 * k.home), 0, 1)

    moves = jax.vmap(lambda die: legal_moves(k, s, counts, die))(jnp.arange(1, 7))
    captures = (moves.legal & moves.captured.any((2, 3))).any(1)
    unlucky = jnp.clip(per_player(k, s.lost - s.captures)[s.current] / 4, -1, 1)
    capture_luck = (0.8 + 1.6 * behind + 0.7 * unlucky) / jnp.maximum(captures.sum(), 1)

    waiting = (s.tokens[mover(k, s)] == YARD).sum()
    wait = jnp.minimum(s.since[s.current], 9)
    owed = jnp.clip((s.rolls[s.current] / 6 - s.all_sixes[s.current]) / 3, -1, 1)
    six_luck = moves.legal[5].any() * (0.1 * waiting + 0.022 * wait ** 2 + 0.3 * owed)

    weight = 1 + captures * capture_luck
    weight = weight.at[5].set((weight[5] + six_luck) * 0.4 ** s.sixes.astype(jnp.float32))
    return jnp.where(s.lively, cap_chances(weight / weight.sum()), 1 / 6)


def cap_chances(chances):
    """Cap every face at MAX_DIE_PROBABILITY, sharing the excess between the rest in proportion
    to their chances, as capChances in dice.ts. Unrolled: each pass fixes at least one more
    face at the cap, and a pass with no excess changes nothing, so six passes always settle."""
    capped = chances
    for _ in range(6):
        excess = jnp.maximum(capped - MAX_DIE_PROBABILITY, 0).sum()
        free = jnp.where(capped < MAX_DIE_PROBABILITY, capped, 0).sum()
        share = jnp.where(free > 0, excess * capped / jnp.where(free > 0, free, 1.0), excess / 6)
        capped = jnp.where(capped >= MAX_DIE_PROBABILITY, MAX_DIE_PROBABILITY, capped + share)
    return capped


def next_seat(k: Kind, s: State):
    order = (s.current + jnp.arange(1, k.seats + 1)) % k.seats
    return order[jnp.argmax(playing(s)[order])]


class Rolled(NamedTuple):
    """What a roll leads to: `idle` when no token can move, or otherwise one of `after`."""
    can_move: jax.Array
    legal: jax.Array
    idle: State
    after: State  # one for each token
    won: jax.Array  # whether that move wins for the current player


def play_roll(k: Kind, s: State, counts, die) -> Rolled:
    is_six = die == 6
    sixes = jnp.where(is_six, s.sixes + 1, 0)
    rolled = s._replace(
        sixes=sixes, since=s.since.at[s.current].set(jnp.where(is_six, 0, s.since[s.current] + 1)),
        rolls=s.rolls.at[s.current].add(1), all_sixes=s.all_sixes.at[s.current].add(is_six))
    moves = legal_moves(k, s, counts, die)
    forfeited = s.forfeit & (sixes == 3)
    following = next_seat(k, s)

    def turn(state: State, again):
        return state._replace(
            current=jnp.where(again, state.current, following), sixes=jnp.where(again, state.sixes, 0))

    me = mover(k, s)

    def play(to, moved, captured):
        tokens = jnp.where(captured, YARD, s.tokens)
        tokens = tokens.at[me].set(jnp.where(moved, to, tokens[me]))
        done = finished(k, tokens)
        won = done[me] & done[(me + 2) % 4] if k.teams else done[me]
        again = is_six | (s.capture_bonus & captured.any()) | (s.home_bonus & (to == k.home))
        counted = rolled._replace(
            tokens=tokens, captures=s.captures.at[s.current].add(captured.any()), lost=s.lost + captured.sum(1))
        return turn(counted, again), won

    after, won = jax.vmap(play)(moves.to, moves.moved, moves.captured)
    legal = moves.legal & ~forfeited
    return Rolled(legal.any(), legal, turn(rolled, is_six & ~forfeited), after, won)


# The network


class Weights(NamedTuple):
    seats: jax.Array  # [seats, seat inputs, HIDDEN]
    rules: jax.Array  # [rules, HIDDEN]
    bias_1: jax.Array
    layer_2: jax.Array  # [HIDDEN_2, HIDDEN]
    bias_2: jax.Array
    layer_3: jax.Array


def from_flat(k: Kind, flat) -> Weights:
    """From the order used by src/network.ts and by the weights files."""
    if flat.shape != (k.size,): raise ValueError('These weights do not fit the network')
    ends = np.cumsum([k.seats * k.seat_inputs * HIDDEN, k.rules * HIDDEN, HIDDEN, HIDDEN * HIDDEN_2, HIDDEN_2])
    a, b, c, d, e, f = jnp.split(flat, ends)
    return Weights(a.reshape(k.seats, k.seat_inputs, HIDDEN), b.reshape(k.rules, HIDDEN), c,
                   d.reshape(HIDDEN_2, HIDDEN), e, f)


def to_flat(w: Weights): return np.concatenate([np.asarray(part, np.float32).ravel() for part in w])


def random_weights(k: Kind, key) -> Weights:
    keys = jax.random.split(key, 3)
    draw = lambda key, count, size: jax.random.uniform(key, (count,), minval=-size, maxval=size)
    # About 25 inputs are active at once, however many there are.
    return from_flat(k, jnp.concatenate([
        draw(keys[0], k.inputs * HIDDEN, (3 / 25) ** 0.5), jnp.zeros(HIDDEN),
        draw(keys[1], HIDDEN * HIDDEN_2, (6 / HIDDEN) ** 0.5), jnp.zeros(HIDDEN_2),
        draw(keys[2], HIDDEN_2, 0.1 / HIDDEN_2 ** 0.5)]))


def capture_risk(k: Kind, s: State, counts):
    """[seats, 4] rough chance that an opponent captures this token before its owner's next turn.

    This mirrors captureRisk and attackerChances in src/evaluate.ts. One opponent's tokens
    share that opponent's one roll, so what counts is the set of faces that capture, not how
    many tokens could: a locked pair needs an even roll and goes half as far, a third token
    on its square is free and moves alone, a pair of your own falls only to an opposing pair,
    landing together or completed by a token joining one that waits there, and a token in the yard joins in only by a six to its start square and then the exact
    bonus roll, once per colour. Faces past 6 need a bonus chain, counted roughly.
    """
    seat = jnp.arange(k.seats)
    safe = safe_squares(k)
    at = squares(k, s.tokens)
    # How many of this token's side stand here: partners defend together, so a pair of them
    # is a pair too. Without blocks nobody may land on a pair at all.
    own_pair = jnp.take_along_axis(counts, at, 1) >= 2
    exposed = (s.tokens >= 0) & (s.tokens <= k.last) & ~safe[at] & ~(own_pair & ~s.blocks)

    # Whose tokens each opponent moves on their turn: their own, or their partner's once
    # they have finished. A finished opponent in a solo game gets no turn at all.
    done = finished(k, s.tokens)
    mover_seat = jnp.where(done, (seat + 2) % 4, seat) if k.teams else seat
    mover_tokens = s.tokens[mover_seat]
    mover_at = square_of(k, mover_seat[:, None], mover_tokens)
    on_ring = (mover_tokens >= 0) & (mover_tokens <= k.last)
    in_yard = (mover_tokens == YARD).any(1)
    # [attacker, square] how many of the mover's tokens stand there, grouped as they move.
    grouped = ((mover_at[:, :, None] == jnp.arange(k.ring)) & on_ring[:, :, None]).sum(1)
    # The progress a token of this mover on each square must have; past the end of its path
    # it turns into its home column, so a square just past its own start is out of reach.
    progress = (jnp.arange(k.ring)[None, :] - mover_seat[:, None] * 13) % k.ring

    # [victim seat, victim token, attacker, distance] the group that many squares behind.
    distance = jnp.arange(1, 13)
    behind = (at[:, :, None, None] - distance) % k.ring
    group = grouped[seat[None, None, :, None], behind]
    reached = (group > 0) & (progress[seat[None, None, :, None], behind] + distance <= k.last)
    # A pair on a safe square is not locked: its tokens move alone.
    locked = s.blocks & ~safe[behind]
    pairs = jnp.where(locked, group // 2, 0)
    lone = jnp.where(locked, group % 2, group)
    # A lone token captures a lone token, within 6 on the roll or 7 to 12 through a bonus
    # chain; only a pair captures a pair, and a pair goes half the roll, so at most 3.
    joins = jnp.moveaxis(counts[:, at], 0, 2) > 0
    can_take = ~own_pair[:, :, None] | joins
    lone_reaches = reached & (lone > 0) & can_take[:, :, :, None]
    pair_reaches = reached & (pairs > 0)
    faces = jnp.stack([lone_reaches[:, :, :, die - 1]
                       | (pair_reaches[:, :, :, die // 2 - 1] if die % 2 == 0 else False)
                       for die in range(1, 7)], -1)
    bonus_faces = lone_reaches[:, :, :, 6:]

    # Rough chances of each face for each attacker, as attackerChances: capture faces share
    # the lively boost, a six gets the yard, wait and owed boosts, and no face passes the
    # cap, though here the excess is simply dropped rather than shared out again.
    steps = per_player(k, jnp.maximum(s.tokens, 0).sum(1))
    others = playing(s)[None, :] & ~jax.vmap(lambda c: side_of(k, c))(seat) & ~done[None, :]
    lead = jnp.where(others.any(1), jnp.where(others, steps[None, :], -jnp.inf).max(1) - steps, 0)
    behind_boost = jnp.clip(lead / (2 * k.home), 0, 1)
    unlucky = jnp.clip(per_player(k, s.lost - s.captures) / 4, -1, 1)
    capture_boost = 0.8 + 1.6 * behind_boost + 0.7 * unlucky
    waiting = (mover_tokens == YARD).sum(1)
    wait = jnp.minimum(s.since, 9)
    owed = jnp.clip((s.rolls / 6 - s.all_sixes) / 3, -1, 1)
    six_boost = 0.1 * waiting + 0.022 * wait ** 2 + 0.3 * owed
    in_a_row = jnp.where(seat == s.current, s.sixes, 0).astype(jnp.float32)

    per_face = capture_boost / jnp.maximum(faces.sum(-1), 1)
    weight = 1 + faces * per_face[:, :, :, None]
    weight = weight.at[:, :, :, 5].set((weight[:, :, :, 5] + six_boost) * 0.4 ** in_a_row)
    chance = jnp.where(s.lively, jnp.minimum(weight / weight.sum(-1, keepdims=True),
                                             MAX_DIE_PROBABILITY), 1 / 6)

    risk = (faces * chance).sum(-1)
    # Two rolls in a row: a six to close in, then the capturing face.
    risk = risk + chance[:, :, :, 5] * ((bonus_faces & ~faces) * chance).sum(-1)
    # Out of the yard: a six to the start square, then the bonus roll. The start square
    # itself is safe, so a distance of 0 never counts.
    from_yard = (at[:, :, None] - mover_seat[None, None, :] * 13) % k.ring
    yard_roll = jnp.take_along_axis(chance, jnp.clip(from_yard - 1, 0, 5)[:, :, :, None], -1)[:, :, :, 0]
    risk = risk + jnp.where(in_yard[None, None, :] & can_take
                            & (from_yard >= 1) & (from_yard <= 6), chance[:, :, :, 5] * yard_roll, 0)

    enemy = ~jax.vmap(lambda c: side_of(k, c))(seat)
    attacker = playing(s)[None, :] & enemy & (True if k.teams else ~done[None, :])
    return jnp.where(exposed, jnp.minimum((risk * attacker[:, None, :]).sum(-1), 1), 0.0)


def inputs(k: Kind, s: State):
    """What the network sees: [seats, seat inputs] and [rules]."""
    counts = side_counts(k, s.tokens)
    here = playing(s)
    exists = s.tokens != NONE
    place = (s.tokens[:, :, None] == jnp.arange(YARD, k.home + 1)).sum(1).astype(jnp.float32)
    risk = capture_risk(k, s, counts)
    at = squares(k, s.tokens)
    is_safe = safe_squares(k)[at] & (at < k.ring)
    totals = jnp.stack([
        jnp.ones(k.seats),
        jnp.arange(k.seats) == s.current,
        jnp.maximum(s.tokens, 0).sum(1) / (4 * k.home),
        place[:, 0] / 4,
        place[:, -1] / 4,
        risk.sum(1),
        (risk * (s.tokens + 10)).sum(1) / k.home,
        is_safe.sum(1) / 4,
        jnp.where(s.lively, jnp.minimum(s.since, 8) / 8, 0),
    ], 1)
    seats = jnp.concatenate([jnp.minimum(place, 1), jnp.maximum(place - 1, 0), totals], 1) * here[:, None]
    rules = [s.blocks, s.forfeit, s.capture_bonus, s.home_bonus, s.sixes / 2, s.lively]
    if k.seats == 6: rules.append(exists[:, 3].any())
    return seats, jnp.stack([jnp.asarray(r, jnp.float32) for r in rules])


def log_chances(k: Kind, w: Weights, s: State):
    """[seats] log of the chance that each player is the next to finish, or that their pair wins."""
    seats, rules = inputs(k, s)
    seen = jnp.einsum('ci,sih->csh', seats, w.seats)
    c, me = jnp.meshgrid(jnp.arange(k.seats), jnp.arange(k.seats), indexing='ij')
    hidden = seen[c, (c - me) % k.seats].sum(0) + rules @ w.rules + w.bias_1
    hidden_2 = jax.nn.relu(hidden) @ w.layer_2.T + w.bias_2
    ratings = jax.nn.relu(hidden_2) @ w.layer_3
    if k.teams:
        lead = ratings[0] + ratings[2] - ratings[1] - ratings[3]
        return jax.nn.log_sigmoid(jnp.stack([lead, -lead, lead, -lead]))
    return jax.nn.log_softmax(jnp.where(playing(s), ratings, -1e9))


def chances(k: Kind, w: Weights, s: State): return jnp.exp(log_chances(k, w, s))


# Playing


class Step(NamedTuple):
    state: State
    won: jax.Array
    result: jax.Array  # [seats] 1 for the winners, if this ended the game


def play_turn(k: Kind, w: Weights, s: State, key) -> Step:
    """Roll once, and play the move that looks best to the network without looking ahead."""
    counts = side_counts(k, s.tokens)
    die = 1 + jax.random.categorical(key, jnp.log(die_chances(k, s, counts)))
    roll = play_roll(k, s, counts, die)
    looks = jax.vmap(lambda after: chances(k, w, after)[s.current])(roll.after)
    token = jnp.argmax(jnp.where(roll.legal, jnp.where(roll.won, 2.0, looks), -1.0))
    state = jax.tree.map(lambda idle, after: jnp.where(roll.can_move, after[token], idle), roll.idle, roll.after)
    won = roll.can_move & roll.won[token]
    return Step(state, won, side_of(k, s.current).astype(jnp.float32))


def usual_game(k: Kind, seats, first) -> State:
    """The start of a game with the usual rules. `seats` says which are taken."""
    count = 2 if k.seats == 6 else 4
    tokens = jnp.where(seats[:, None] & (jnp.arange(TOKENS) < count), YARD, NONE)
    none, yes = jnp.zeros(k.seats, jnp.int32), jnp.array(True)
    return State(tokens, first, jnp.array(0), none, none, none, none, none, yes, yes, yes, yes, yes)


def random_game(k: Kind, key) -> State:
    """Mostly the usual rules, with enough of the others to play them well too."""
    keys = jax.random.split(key, 8)
    chance = lambda i, p: jax.random.uniform(keys[i]) < p
    if k.teams: count = k.seats
    elif k.seats == 6: count = jnp.where(chance(0, 0.6), 6, jax.random.randint(keys[1], (), 2, 6))
    else: count = jax.random.choice(keys[1], jnp.array([2, 3, 4]), p=jnp.array([0.5, 0.15, 0.35]))
    seats = jax.random.permutation(keys[2], k.seats) < count
    if k.seats == 4: # Two players usually sit opposite each other.
        opposite = jnp.arange(4) % 2 == jax.random.randint(keys[0], (), 0, 2)
        seats = jnp.where((count == 2) & chance(3, 0.7), opposite, seats)
    first = jnp.argmax(jnp.where(seats, jax.random.uniform(keys[4], (k.seats,)), -1))
    game = usual_game(k, seats, first)
    if k.seats == 6:
        four = jnp.where(seats[:, None], YARD, NONE)
        game = game._replace(tokens=jnp.where(chance(5, 0.15), four, game.tokens))
    odd = jax.random.uniform(keys[6]) < 0.3
    flips = jax.random.uniform(keys[7], (5,))
    return game._replace(
        blocks=~odd | (flips[0] < 0.5), forfeit=~odd | (flips[1] < 0.5), capture_bonus=~odd | (flips[2] < 0.5),
        home_bonus=~odd | (flips[3] < 0.5), lively=flips[4] < 0.8)
