#!/usr/bin/env bash
# Daily backup of the CPG Studio database (SQLite): a consistent copy made with SQLite's own backup, compressed, kept for
# 14 days. The manual copies made before a deployment (studio.sqlite.before-*) are kept for 30 days.
# Run by cron on the server (see deploy/README.md). Usage: bash deploy/backup.sh [data-dir] [backup-dir]
set -Eeuo pipefail
data="${1:-$HOME/apps/studio/.cpg-studio}"
dest="${2:-$HOME/backups/studio}"
mkdir -p "$dest"
stamp="$(date +%Y%m%d-%H%M%S)"
python3 - "$data/studio.sqlite" "$dest/studio-$stamp.sqlite" <<'PY'
import sqlite3, sys
src = sqlite3.connect(f"file:{sys.argv[1]}?mode=ro", uri=True)
out = sqlite3.connect(sys.argv[2])
src.backup(out)
out.close()
ok = sqlite3.connect(sys.argv[2]).execute("pragma integrity_check").fetchone()[0]
if ok != "ok":
    raise SystemExit(f"integrity check failed: {ok}")
PY
gzip -f "$dest/studio-$stamp.sqlite"
find "$dest" -name 'studio-*.sqlite.gz' -mtime +14 -delete
find "$data" -maxdepth 1 -name 'studio.sqlite.before-*' -mtime +30 -delete
echo "backup ok: $dest/studio-$stamp.sqlite.gz ($(du -h "$dest/studio-$stamp.sqlite.gz" | cut -f1))"
