#!/usr/bin/env bash
# نسخة احتياطية يومية لقاعدة البيانات (ضعه في cron): ./scripts/backup.sh
set -e
mkdir -p backups
docker compose exec -T db pg_dump -U scq scq | gzip > "backups/scq-$(date +%F).sql.gz"
find backups -name 'scq-*.sql.gz' -mtime +14 -delete
echo "backup ok"
