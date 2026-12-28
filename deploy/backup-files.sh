#!/usr/bin/env bash
# Daily copy of the files of CPG Studio: the documents of the client projects and the pictures. backup.sh keeps the database.
# A file never changes once it is received, so only the new ones are copied. A file deleted in Studio stays in the copy.
# Usage: bash deploy/backup-files.sh [data-dir] [backup-dir]
set -Eeuo pipefail
data="${1:-$HOME/apps/studio/.cpg-studio}"
dest="${2:-$HOME/backups/studio-files}"
mkdir -p "$dest"
chmod 700 "$dest"
for folder in job-files catalog-images geoview-photos chat-files; do
  [ -d "$data/$folder" ] || continue
  rsync --archive --ignore-existing --exclude=/pieces/ "$data/$folder/" "$dest/$folder/"
done
echo "$(date +%F) files backup ok: $(du -sh "$dest" | cut -f1)"
