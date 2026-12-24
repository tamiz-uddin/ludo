# Ludo

A 3D Ludo game for the browser, for two to four people or bots on one device, or up to six online.

## Packages

- `apps/web`: the whole application. Next.js serves the menus and 3D board, and `server/` runs online games with Socket.IO in the same process.
- `packages/ai`: easy, medium, hard and expert bots. Hard and Expert look ahead with expectiminimax. Hard judges
  positions with a formula, and Expert with a small neural network that learnt by playing itself. With six
  players Hard uses that network too, and looks less far ahead.
- `packages/protocol`: the messages between app and server, checked with Zod.
- `packages/engine`: the rules, as pure functions over JSON state. No UI, network or randomness. Its lively dice
  (`src/dice.ts`) lean with the game. A six is likelier with tokens in the yard, after a long wait or after few sixes. A
  number that captures comes up about 30% of the time instead of 17%, and more for whoever is behind or has lost tokens.
  They treat every player alike, and a switch in the setup turns them off for even dice.

## Commands

    pnpm install
    pnpm dev         # http://localhost:3000
    pnpm test
    pnpm test:e2e    # plays full games in the installed Google Chrome
    pnpm typecheck
    pnpm build
    pnpm start       # production, after a build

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

In a game, tap the dice to roll and tap a ringed token to move it. On a keyboard, `Space` or `R` rolls and `1` to `4`
move a token, or `Tab` shows the same choices as buttons. When only one token can move,
it moves by itself. Drag the board to turn it, pull it up or down from
the top or bottom to tilt it, and pinch or scroll to zoom. Three seconds after you let go, it turns back and zooms out. The menu has sound and graphics settings.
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

Men see actresses in their yard and women see actors. Everyone starts in Bangladesh, and each capture moves that player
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
two seconds. Anyone can mute a player on their own device. Nothing filters what people write, also not in quick matches.

The host of a room can pause the game from the menu. Nobody can roll or move, bots included, until the host resumes it. The
player whose turn it is then gets their whole time again. If the host leaves for good, the next host can resume. A pause ends
by itself after 10 minutes, so nobody is left waiting. Quick matches have no host, so they cannot be paused.

The **Stats** button in a game shows each player's chance of winning, progress, rolls, sixes, captures and lost tokens. The
expert's neural network estimates the chances, so they are a guide and not exact.

## Leaderboard

The leaderboard on the first screen ranks online players by wins, over the last seven days or all time. With the same
wins, whoever played fewer matches is ahead.

- A match counts once two or more people have started it and someone wins. Bots are not listed.
- Leaving early counts as a loss. A win does not count if a bot was playing for that person at the end.
- There are no accounts. Each browser makes up a secret id and keeps it in local storage, so clearing the browser's data or
  changing device starts a new entry. Someone determined can use several browsers to win against themselves.
- The server stores a hash of the id, the last name used, and the time and result of each match. Names are public, are not
  checked, and stay until you delete them.

It is one SQLite file, `apps/web/data/ludo.db`, which Git ignores and updates leave alone. Set `DATA_FILE` to keep it
somewhere else. Include it in your backups, with the `-wal` file next to it.

To play from other devices on your network, run `pnpm build` and `pnpm start`, then open
`http://<this computer's address>:3000` on them.

Settings are environment variables, listed in `apps/web/.env.example`.

## Deploying to a server with PM2

`ecosystem.config.cjs` runs the app with PM2, and `deploy/nginx.conf` puts Nginx in front of it for the domain and HTTPS.
The server needs Git, Node.js 22.18 or newer, pnpm, PM2 and Nginx. In the project folder:

    pnpm install --frozen-lockfile
    pnpm build
    pm2 start ecosystem.config.cjs
    pm2 save
    pm2 startup      # prints a command to run, so the app returns after a reboot

Then set your domain in a copy of `deploy/nginx.conf`, following the steps at the top of it. It also keeps copies of the
scripts, photos and sounds, so Nginx can answer for them by itself.

To update:

    git pull
    pnpm install --frozen-lockfile
    pnpm build
    pm2 restart ludo

Restarting ends every online game. Run one copy only, never PM2's cluster mode: each copy would have its own rooms, and
players would not find each other's. `pm2 logs ludo` shows errors.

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
- Only a pair can capture a pair. A lone token can land on one, but nothing happens, and it cannot go on until the pair has.
- The rule for pairs can be turned off. Then tokens always move alone, and opponents can pass a pair but not land on it.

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
