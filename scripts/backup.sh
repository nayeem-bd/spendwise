#!/bin/sh
# Encrypted backup of the cloud database: every public table plus the logins.
# Needs Docker, BACKUP_DB_URL and BACKUP_PASSPHRASE. Receipt photos (Storage) are not included.
# Encrypted because this repo is public, so anyone can download its workflow artifacts.
# usage: scripts/backup.sh <output file>
set -eu
: "${BACKUP_DB_URL:?is not set}" "${BACKUP_PASSPHRASE:?is not set}"
export BACKUP_DB_URL BACKUP_PASSPHRASE
umask 077
dir=$(mktemp -d)
trap 'rm -f "$dir/dump.sql" "$dir/dump.sql.gz"; rmdir "$dir"' EXIT

docker run --rm -e BACKUP_DB_URL postgres:17 sh -c \
  'pg_dump "$BACKUP_DB_URL" --data-only --no-owner -t "public.*" -t auth.users -t auth.identities' >"$dir/dump.sql"
grep -q 'PostgreSQL database dump complete' "$dir/dump.sql" || { echo 'The dump is incomplete' >&2; exit 1; }

gzip "$dir/dump.sql"
openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass env:BACKUP_PASSPHRASE -in "$dir/dump.sql.gz" -out "$1"
# Prove it opens again before trusting it.
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:BACKUP_PASSPHRASE -in "$1" | gzip -t
