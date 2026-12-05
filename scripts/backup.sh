#!/usr/bin/env sh
# Daily backup of the database and uploaded photos (docker compose deployment).
#   crontab: 0 2 * * *  cd /path/to/wildalert && ./scripts/backup.sh
set -e
out="backups/$(date +%F)"; mkdir -p "$out"
docker compose exec -T mongo mongodump --archive --gzip --db wildlife_rescue > "$out/db.archive.gz"
docker compose cp app:/app/server/uploads "$out/uploads"
find backups -maxdepth 1 -mindepth 1 -mtime +14 -exec rm -rf {} +
echo "Backup written to $out"
