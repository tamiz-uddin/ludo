#!/bin/sh
# Back up the leaderboard SQLite database.
#
# Usage:
#   deploy/backup-leaderboard.sh [database-file] [backup-folder]
#
# Defaults match ecosystem.config.cjs: /var/lib/ludo/ludo.db, backed up into
# /var/lib/ludo/backups. For a local database:
#   deploy/backup-leaderboard.sh apps/web/data/ludo.db backups
#
# Each run writes ludo-YYYYMMDD-HHMMSS.db in the backup folder and deletes
# backups older than 14 days. Run it from cron, e.g. daily at 03:30:
#   30 3 * * * /path/to/ludo/deploy/backup-leaderboard.sh
#
# Restore: stop the app, copy a backup over the database file (and delete any
# -wal/-shm files next to it), then start the app. See README.md.
set -eu

db=${1:-/var/lib/ludo/ludo.db}
dir=${2:-/var/lib/ludo/backups}

if [ ! -f "$db" ]; then
  echo "backup-leaderboard: no database at $db" >&2
  exit 1
fi

mkdir -p "$dir"
stamp=$(date +%Y%m%d-%H%M%S)
out="$dir/ludo-$stamp.db"

if command -v sqlite3 >/dev/null 2>&1; then
  # .backup takes a consistent copy even while the app is writing.
  # -bail, or sqlite3 reports the error but still exits 0 with an empty file.
  if ! sqlite3 -bail "$db" ".backup '$out'"; then
    rm -f "$out"
    echo "backup-leaderboard: backup failed" >&2
    exit 1
  fi
else
  # Without sqlite3, copy the database and its write-ahead log together.
  # This can catch the files mid-write, so prefer installing sqlite3
  # (apt install sqlite3) and treat these copies as a last resort.
  echo "backup-leaderboard: sqlite3 not found, copying files instead" >&2
  cp "$db" "$out"
  if [ -f "$db-wal" ]; then
    cp "$db-wal" "$out-wal"
    echo "backup-leaderboard: kept $out-wal with it; restore both together" >&2
  fi
fi

# Prune backups older than 14 days. Only files this script made.
find "$dir" -name 'ludo-*.db' -type f -mtime +14 -delete
find "$dir" -name 'ludo-*.db-wal' -type f -mtime +14 -delete

echo "backup-leaderboard: wrote $out"
