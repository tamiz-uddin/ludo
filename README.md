# Ludo

[![CI](https://github.com/tamiz-uddin/ludo/actions/workflows/ci.yml/badge.svg)](https://github.com/tamiz-uddin/ludo/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

A 3D Ludo game for the browser, for two to four people or bots on one device, or up to six online.
Version 0.1.0. The code is MIT-licensed; photos and sounds have their own licences — see
[Licensing](#licensing) at the end, including a few files whose origin is still unknown.

## How to play

Roll a six to bring a token out of your yard, race it around the board, and bring all your tokens
home first. Landing on an opponent sends their token back to their yard; the four start squares and
four stars are safe. A six, a capture or reaching home grants one more roll, and reaching home needs
an exact roll. The full rules, including pairs, teams and the board for six, are at the end of this
file, and the game itself has a "How to play" sheet on the home screen and in the menu.

Tap the dice to roll and tap a ringed token to move it. On a keyboard, `Space` or `R` rolls, `1` to
`4` move a token, and `Tab` shows the same choices as buttons.

**Lively dice, disclosed:** by default the dice are not even. A six is likelier when you have tokens
in the yard, have waited a long time for one, or have rolled few sixes; a number that captures comes
up about 30% of the time instead of 17%, and more for whoever is behind or has lost tokens. The
boosts treat every player alike, they are shown to players before they join an online game, and no
single face can ever exceed a 45% chance, however the boosts stack. A switch in the setup turns
lively dice off for even dice, where every face is exactly one in six.

## Packages

- `apps/web`: the whole application. Next.js serves the menus and 3D board, and `server/` runs online games with Socket.IO in the same process.
- `packages/ai`: easy, medium, hard and expert bots. Hard and Expert look ahead with expectiminimax. Hard judges
  positions with a formula, and Expert with a small neural network that learnt by playing itself. With six
  players Hard uses that network too, looking one roll ahead to Expert's two: deeper search measured
  weaker there, not stronger, until that network is retrained. Online bots get 25 ms a move because
  all rooms share one thread. Search keeps the deepest
  depth it finishes inside its time budget, and stops early when the next depth plainly cannot fit.
- `packages/protocol`: the messages between app and server, checked with Zod.
- `packages/engine`: the rules, as pure functions over JSON state. No UI, network or randomness. Its lively dice
  (`src/dice.ts`) lean with the game. A six is likelier with tokens in the yard, after a long wait or after few sixes. A
  number that captures comes up about 30% of the time instead of 17%, and more for whoever is behind or has lost tokens.
  They treat every player alike, no face can exceed a 45% chance however the boosts stack, and a switch in the
  setup turns them off for even dice. Players are told this before joining; see "How to play" above.

## Commands

    pnpm install --frozen-lockfile
    pnpm dev            # http://localhost:3000
    pnpm test:fast      # everything except the slow suites; what CI runs on pull requests
    pnpm test:slow      # bot-strength and engine-simulation suites; nightly CI runs these
    pnpm test           # everything
    pnpm test:protocol  # just the protocol package
    pnpm coverage       # full suite with a coverage report (no thresholds yet)
    pnpm lint           # Biome
    pnpm format:check   # Biome formatter, config and JSON files only for now
    pnpm test:e2e       # plays full games in the installed Google Chrome
    pnpm typecheck
    pnpm build
    pnpm start          # production, after a build

Node.js 22.18 or newer and pnpm are needed; the pnpm version is pinned in `packageManager` in the
root `package.json`. CI runs lint, format check, typecheck, the fast tests and a build on every push
and pull request to `main`, plus browser tests in Chromium with WebKit and Firefox smoke tests. A
nightly workflow runs the full suite with coverage and checks that the Python/JAX copy of the rules
still agrees with the TypeScript one.

The browser tests draw the 3D board on the graphics card. On a computer without one, run them with `E2E_SOFTWARE=1`, which
takes about five times as long.

To compare bots over many games: `pnpm --filter @ludo/ai arena hard medium 1000`

To train a new expert bot, give a file for the weights, the minutes and the number of threads. If the file exists,
training continues from it. Then pack the result into the app:

    pnpm --filter @ludo/ai train /path/to/weights.bin 20 8
    pnpm --filter @ludo/ai pack-weights /path/to/weights.bin

The expert has separate weights for team games and for the board for six. To train or pack those, add `team` or `six`:

    pnpm --filter @ludo/ai train /path/to/six.bin 20 8 0.005 0.0005 0.8 six
    pnpm --filter @ludo/ai pack-weights /path/to/six.bin six
    pnpm --filter @ludo/ai arena expert hard 100 6

A GPU plays about 70 times as many games. `packages/ai/gpu` has the same rules, network and training in Python with JAX, for
a GPU machine such as Google Colab. Its files work with `pack-weights`. After changing the rules or the network, change
them there too, and check that both sides agree before training:

    cd packages/ai
    node scripts/cases.ts /tmp/cases.json
    python gpu/check.py /tmp/cases.json
    pnpm unpack-weights /tmp/solo.bin      # continue from the weights in the app
    python gpu/train.py /tmp/solo.bin solo --minutes 10

The browser tests build into `.next-e2e`, so they do not disturb a server you have running.

When only one token can move,
it moves by itself. Drag the board to turn it, pull it up or down from
the top or bottom to tilt it, and pinch or scroll to zoom. The board stays turned the way you leave it; three seconds after you let go, it zooms back out. The menu has sound and graphics settings.
Besides the recordings, `apps/web/lib/funny.ts` makes cartoon sounds in code, for sixes, wasted rolls, pairs and chat reactions.
Automatic graphics drops shadows, reflections and most particles when the opening sweep or two dice rolls in a row run
below 35 frames a second, and makes the picture coarser if that is not enough. It remembers a slow device for a week, and
starts light on phones with 2 GB of memory or less. The fastest setting does all of this from the start. Players whose
device asks for reduced motion get no animations at all.

A local game survives a refresh, but not closing the tab.

Every player sees the board with their own yard at the bottom left, or at the bottom of the board for six, and all the
pictures upright. On a shared device it
is the first person's yard, and viewers see red at the top left.

## Installing and playing offline

Over HTTPS the game can be installed: Chrome and Edge show an Install app button in the menu, and on an iPhone it is Add
to Home Screen in Safari's Share menu. After the first visit it also opens without a connection, for games on one device.
Online play always needs one.

`apps/web/server/service-worker.js` runs in the browser and does the saving. It keeps the scripts of the current build,
and each photo and sound once it has been used. An installed app saves all the photos and sounds, about 4.5 MB, unless
the phone is set to save data. A new build is used at the next visit, and never swaps files under a game being played.
None of this runs under `pnpm dev`.

Browsers keep photos, sounds and icons for 30 days. To replace a picture sooner, give the new one a different file name.

## Board photos

Each player chooses whose photos appear in their own yard: actresses, actors, or no photos (a plain
yard). It is a photo preference only — it asks nothing about the player, and nobody is asked for a
gender. Everyone starts in Bangladesh, and each capture moves that player
to another region: India, Pakistan, Tamil, Turkey, Hollywood, Spain, Russia, Norway, Italy, Brazil and Korea, then
Bangladesh again with another photo. Each game picks its own stars and its own order of regions, the same for everyone in
the room. `apps/web/lib/photos.ts` lists the pictures, which are in
`apps/web/public/board`. To add one, put a square picture about 640 pixels wide there and add a line with its region and
who it shows. Give the author and licence of any photo you did not take, and `/credits` will show them.

## Online play

The server rolls the dice, checks every move and runs the turn clock. Rooms live in its memory,
so restarting it ends every online game. It needs a host that runs one long-lived Node.js process,
not a serverless one.

Quick match seats strangers together with the default rules. The game starts 10 seconds after a second
person joins, or almost at once when all four seats fill. With six seats it waits 30
seconds. It adds no bots, except in a two against two match, where they take the empty seats.

In the lobby of a two against two room, players choose partners by changing seats. Anyone can take a free or bot's seat, and
the host can also swap with a person. Bots fill the seats still empty when the host starts.

A room you create is private: only people with its link or code can join. Its host can also show it under Open rooms, where
anyone can join while a seat is free. Quick matches that are still gathering appear there too. The list shows the host's
name and refreshes every few seconds.

Anyone can watch a match without a seat. Quick matches, and rooms shown under Open rooms, appear under Live matches while
they are being played. A private match can be watched only by someone with its link or code. Everyone in the room sees how
many viewers there are, up to 50. Viewers are sent away when the room closes or its host changes the players.

A player has 10 seconds to roll or move before it is done for them, or 5 while offline. After three misses in a row, or
while they are offline, a bot plays for them until they come back. They can also hand their turns to the bot at once from
the menu. It then plays until they press I'm back, even if their connection drops in between.

A browser keeps the secret for its seat in local storage, so someone who closes the tab or the browser goes straight back to
their match when they open the site again. If the seat is open in another tab, or the link is for another room, the menu
offers to rejoin instead. The seat lasts as long as the room: until they leave for good, the server restarts, or nobody has
been connected for five minutes. In the lobby it is given up after a minute, or five seconds in a quick match.

Players can send messages and reactions, in the lobby and during the game. Viewers see them but cannot write. The last 50
messages are kept with the room, in memory only, and are never logged. Each connection can send five at once, then one every
two seconds.

Chat with strangers needs care, and the game says so before you join a quick or open room: anyone
there can write to you, so do not share personal information. Names and messages pass through a
profanity filter, which is a safety net, not a guarantee — determined people can write around any
filter. Anyone can mute a player for the room, block them on their own device so the block outlives
the room, or report a message. Reports from two different players — or from the room's host alone —
mute that player in chat for the rest of the room. Message text is never stored or logged.

The host of a room can pause the game from the menu. Nobody can roll or move, bots included, until the host resumes it. The
player whose turn it is then gets their whole time again. If the host leaves for good, the next host can resume. A pause ends
by itself after 10 minutes, so nobody is left waiting. Quick matches have no host, so they cannot be paused.

The **Stats** button in a game shows each player's chance of winning, progress, rolls, sixes, captures and lost tokens. The
expert's neural network estimates the chances, so they are a guide and not exact.

## Leaderboard

The leaderboard on the first screen ranks online players by wins, over the last seven days or all time. With the same
wins, whoever played fewer matches is ahead.

- A match counts only when it was a real contest: at least two different identified people started
  it, every human who started it was identified, a winner was still playing for themselves at the
  end, and at least 20 rolls were made, so a result cannot be arranged in a few moves. Bots are not
  listed.
- Leaving early counts as a loss. A win does not count if a bot was playing for that person at the end.
- There are no accounts. Each browser makes up a secret id and keeps it in local storage, so clearing the browser's data or
  changing device starts a new entry. Someone determined can use several browsers to win against themselves; the
  counting rules above make that slower, not impossible.
- The server stores a hash of the id (an HMAC when `LEADERBOARD_SECRET` is set), the last name used,
  and the time and result of each match. Names are public and pass through the same filter as chat.
  "Delete my data" in the leaderboard removes your entry from the server; clearing the browser's
  data alone does not.

It is one SQLite file. Locally it defaults to `apps/web/data/ludo.db`, which Git ignores. In
production keep it outside the checkout — `ecosystem.config.cjs` uses `/var/lib/ludo/ludo.db` — so
replacing the project folder when you update cannot lose it. Set `DATA_FILE` to keep it somewhere
else, and back it up with `deploy/backup-leaderboard.sh` (see below).

To play from other devices on your network, run `pnpm build` and `pnpm start`, then open
`http://<this computer's address>:3000` on them.

Settings are environment variables. `apps/web/.env.example` lists every one with its default:
`PORT`, `HOST`, `WEB_ORIGINS`, `TRUST_PROXY`, `DATA_FILE`, `LEADERBOARD_SECRET` and
`NEXT_PUBLIC_SITE_URL`; the game timings `TURN_MS`, `OFFLINE_TURN_MS`, `QUICK_START_MS`,
`LOBBY_GRACE_MS`, `QUICK_GRACE_MS`, `PAUSE_MS`, `MAX_PAUSES`, `PAUSE_COOLDOWN_MS`, `EMPTY_ROOM_MS`,
`LOBBY_IDLE_MS`, `MAX_ROOM_MS`, `HOST_TRANSFER_MS` and `DRAIN_MS`; and the limits `MAX_ROOMS`,
`MAX_CONNECTIONS`, `MAX_VIEWERS_TOTAL`, `CONNECTIONS_PER_IP` and `ENTRIES_PER_MINUTE`. `PACE`,
`NEXT_DIST_DIR` and `E2E_SOFTWARE` are for tests only. Values are checked at startup: a bad one
stops the server with a message naming it, instead of being silently ignored.

## Deploying to a server with PM2

`ecosystem.config.cjs` runs the app with PM2, and `deploy/nginx.conf` puts Nginx in front of it for the domain and HTTPS.
The server needs Git, Node.js 22.18 or newer, pnpm, PM2 and Nginx. The leaderboard database lives
outside the checkout, at `/var/lib/ludo/ludo.db`; create its folder once, owned by the user PM2 runs
as, and set a stable `LEADERBOARD_SECRET` in `ecosystem.config.cjs` (see `apps/web/.env.example`):

    sudo mkdir -p /var/lib/ludo
    sudo chown "$USER" /var/lib/ludo

In the project folder:

    pnpm install --frozen-lockfile
    pnpm build
    pm2 start ecosystem.config.cjs
    pm2 save
    pm2 startup      # prints a command to run, so the app returns after a reboot

Then set your domain in a copy of `deploy/nginx.conf`, following the steps at the top of it. It also keeps copies of the
scripts, photos and sounds, so Nginx can answer for them by itself, sends security headers, and
keeps game WebSockets open through long quiet turns. HSTS is commented out in it: uncomment it only
in the HTTPS server block, once HTTPS works.

`GET /healthz` answers `200` with a small JSON body while the server is up, for uptime checks and
load balancers. It reveals nothing about rooms or players. Point your monitoring at
`https://your.domain/healthz`.

To update:

    git pull
    pnpm install --frozen-lockfile
    pnpm build
    pm2 restart ludo

On stop or restart the server drains: it stops taking new rooms and waits up to `DRAIN_MS`
(30 seconds by default) for games to finish before closing. PM2's `kill_timeout` in
`ecosystem.config.cjs` is longer than that, so PM2 does not kill it mid-drain. A restart still ends
any game that outlasts the drain. Run one copy only, never PM2's cluster mode: each copy would have
its own rooms, and players would not find each other's. `pm2 logs ludo` shows errors; install
`pm2-logrotate` once so the logs do not fill the disk (commands are in `ecosystem.config.cjs`).

### Backing up and restoring the leaderboard

`deploy/backup-leaderboard.sh` takes a consistent copy of the SQLite database while the app runs
(it uses `sqlite3 .backup` when sqlite3 is installed) and prunes backups older than 14 days:

    deploy/backup-leaderboard.sh                 # /var/lib/ludo/ludo.db -> /var/lib/ludo/backups
    deploy/backup-leaderboard.sh apps/web/data/ludo.db backups   # a local database

Run it daily from cron, for example `30 3 * * * /path/to/ludo/deploy/backup-leaderboard.sh`, and
copy the backups off the server — a backup on the same disk only helps with mistakes, not disk loss.

To restore: stop the app (`pm2 stop ludo`), copy the chosen backup over the database file, delete
any `-wal` and `-shm` files next to it, then start the app again (`pm2 start ludo`):

    cp /var/lib/ludo/backups/ludo-20261226-033000.db /var/lib/ludo/ludo.db
    rm -f /var/lib/ludo/ludo.db-wal /var/lib/ludo/ludo.db-shm

If a backup was made without sqlite3 and has a matching `-wal` file beside it, restore that file
alongside the database instead of deleting it.

The app listens only on the server itself, so visitors must come through Nginx. If another proxy such as Cloudflare sits in
front of Nginx, set up Nginx's `real_ip` module too, or the limits per visitor will count everyone as a few addresses.

## Rules

- A six releases a token. A six, a capture or reaching home grants one more roll; these do not stack.
- A third six in a row ends the turn without a move.
- The four start squares and four stars are safe: no captures, and tokens of any colour can share them.
- Reaching home needs an exact roll.
- Play continues until every place is decided.
- Two tokens of one colour on any other square are a pair. They are locked, and move together by half of a 2, 4 or 6, until
  they reach a safe square or the home column. A third token there moves alone.
- Opponents cannot pass a pair, not even with a pair of their own. Pairs on safe squares do not stop anyone.
- Only a pair can capture a pair. It can land there together, or be made there: a lone token that lands on a pair captures
  nothing and cannot go on until the pair has, but a second token joining it completes a pair and captures.
- The rule for pairs can be turned off. Then tokens always move alone, and opponents can pass a pair but not land on it.

Those are the classic rules. Two more modes, known from other Ludo apps, can be chosen for games on one device and for
rooms, on either board and in teams. Quick match is always classic.

- Master: a player's home column stays shut until they capture a token. Until then, a token that reaches it goes round the
  ring again. It cannot stop on the square before its own start, so a roll that would end there cannot be played.
- Quick: as master, but half of everyone's tokens begin on their start square, and the first token home wins. There is no
  second or third place.
- In a team game a capture by either partner opens both columns, and in a quick one both partners need one token home. Once
  a player has theirs, their other tokens leave the game.

Two against two is a separate game type for four players. Partners sit opposite each other: red with yellow, and green
with blue. It changes these rules:

- Partners cannot capture each other. They can share any square, and two tokens there are a pair even if one is from each. Such a
  pair is not locked, since neither partner could move it.
- A player whose tokens are all home keeps their turn, and rolls and moves for their partner.
- The first pair with all eight tokens home wins, and the game ends there.

Six players is another game type, for online games only. It has a hexagonal board with purple and pink as well, and seats
two to six. There are 78 shared squares. Each colour has two safe ones: its start, marked with an arrow, and its star.
Everyone has two tokens, and the first to bring both home wins, which takes about 20 minutes. "Long game", in the room
settings, gives everyone four tokens and takes about two hours.

Each rule that varies between households is a flag in `packages/engine/src/types.ts`.

## Licensing

The code in this repository is licensed under the MIT licence; see `LICENSE`
(copyright Tamiz Uddin, 2026).

That licence does **not** cover the photos and sounds:

- The named board photos in `apps/web/public/board` are other people's work,
  mostly under Creative Commons licences (CC BY or CC BY-SA, in several
  versions). Each photo's author, licence and source page are recorded in
  `apps/web/lib/photos.ts` and shown on the `/credits` page. Reuse them only
  under their own licences, with the attribution those licences require.
- **Unknown origin — TODO for the owner to confirm or replace:** the four
  generic board photos `red.webp`, `green.webp`, `yellow.webp` and `blue.webp`
  in `apps/web/public/board`, and the three sound clips `cry.mp3`,
  `manush-pannai.mp3` and `turban.mp3` in `apps/web/public/sounds`, have no
  recorded author, source or licence. They are not covered by the MIT licence
  and should not be reused until their origin is confirmed and recorded, or
  they are replaced with files of known licence. The cartoon sounds made in
  code in `apps/web/lib/funny.ts` are part of the code and are MIT-licensed.

Contributors: only add photos or sounds whose author and licence you can
record. See `CONTRIBUTING.md`.
