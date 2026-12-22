#!/usr/bin/env bash
# Logical backup of the CYZOR database (app data in `public`, users in `auth`).
#   DATABASE_URL='postgresql://...' ./scripts/backup-db.sh [output-dir]
# Use the direct or session-pooler connection string from Supabase (Project Settings > Database),
# not the transaction pooler. Backup files contain client data and user emails: store them
# encrypted and never commit them (backups/ is git-ignored).
set -euo pipefail
: "${DATABASE_URL:?Set DATABASE_URL}"
out="${1:-backups}"
mkdir -p "$out"
file="$out/cyzor-$(date -u +%Y%m%dT%H%M%SZ).dump"
pg_dump "$DATABASE_URL" --format=custom --no-owner --no-privileges --schema=public --schema=auth --file="$file"
chmod 600 "$file"
echo "Wrote $file ($(du -h "$file" | cut -f1))"
