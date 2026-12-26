# Security policy

## Reporting a problem

Please report security problems privately through GitHub's private
vulnerability reporting for this repository:

  https://github.com/tamiz-uddin/ludo/security/advisories/new

(Repository → Security tab → "Report a vulnerability".)

Please do not open a public issue for a security problem, and do not include
room codes, seat secrets, leaderboard ids or other people's chat messages in
a report. A short description of what an attacker can do, and the steps to
reproduce it against your own local copy, is enough.

## Supported versions

Only the latest release (currently 0.1.0) and the `main` branch are supported.
There are no backported fixes for older versions.

## Scope notes

- Online rooms, chat and seats live in one server process's memory; the only
  stored data is the leaderboard SQLite file.
- Chat between strangers is filtered, and players can mute, block and report,
  but no filter is complete: do not share personal information in chat.
- If you deploy this yourself, keep `LEADERBOARD_SECRET` set and stable, run
  behind HTTPS, and only set `TRUST_PROXY=1` behind a proxy you control.
  See `apps/web/.env.example` and the README's deployment section.
