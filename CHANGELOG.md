# Changelog

All notable changes to this project are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Master mode: the home column stays shut until you capture a token, and until
  then your tokens go round again.
- Quick mode: as master, but half of your tokens start out and the first token
  home wins. Both modes are for games on one device and for rooms.

### Changed

- Making a pair on an opponent's pair now captures it. Before, only a pair that
  landed there together did.

### Fixed

- Bots play at their own level on a slow connection. A bot whose scripts took
  more than two seconds to load was stopped and started again at every move, so
  it played at medium level, and could stay there for the rest of the game.
- The rules text said another pair could pass a pair. It can only capture it.
- "How to play" now covers the exact roll home, three sixes, safe start squares
  and tokens stuck on a pair, and says how much lively dice change the odds.
- The board stays turned the way the player leaves it, instead of turning back
  after three seconds.

## [0.1.0] - 2026-12-26

First versioned release. The game itself already existed; this release is the
hardening pass around it.

### Added

- CI on every push and pull request (lint, typecheck, fast tests, build, and
  browser tests in Chromium with WebKit/Firefox smoke tests), a nightly full
  suite with coverage and a GPU parity check, and Dependabot updates.
- Biome linting, an EditorConfig, and test tiers: `test:fast`, `test:slow`,
  `test:protocol` and `coverage`.
- `LICENSE` (MIT for the code), `CONTRIBUTING.md`, `SECURITY.md`, issue and
  pull-request templates.
- A `/healthz` endpoint, security headers, and a complete
  `apps/web/.env.example`.
- `deploy/backup-leaderboard.sh` for WAL-safe leaderboard backups, with
  restore steps in the README. The deployed database now lives outside the
  checkout (`/var/lib/ludo/ludo.db`).

### Changed

- Lively dice are disclosed to players before they join, and no die face can
  exceed a 45% chance.
- Yard photos are a preference of their own — actresses, actors or no photos —
  instead of following a mandatory gender choice.
- Chat is filtered, with report and persistent block alongside mute, and
  players are warned before chatting with strangers.
- The leaderboard only counts matches between identified contestants who
  actually played (at least 20 rolls), and players can delete their entry.
