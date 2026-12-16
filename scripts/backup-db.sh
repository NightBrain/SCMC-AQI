#!/bin/sh
# สำรองฐานข้อมูลลง /backups (โฟลเดอร์ backups/ ของโปรเจกต์บน server) รันใน container db-backup
#   weekly         ทุกวันอาทิตย์ 03:00 (ตั้งเวลาไว้ใน docker-compose.yml)
#   before-deploy  ก่อนเปิดเวอร์ชันใหม่ทุกครั้ง (เรียกจาก scripts/deploy.sh)
# แต่ละแบบเก็บ 4 ไฟล์ล่าสุด และจะลบไฟล์เก่าก็ต่อเมื่อไฟล์ใหม่สมบูรณ์แล้วเท่านั้น
set -eu
umask 077

kind="${1:-weekly}"
case "$kind" in weekly | before-deploy) ;; *) echo "backup: ไม่รู้จักแบบ $kind" >&2; exit 2 ;; esac

file="/backups/$kind-$(date +%Y-%m-%d_%H%M%S).sql.gz"
trap 'rm -f "$file.tmp"' EXIT
pg_dump --dbname="$DATABASE_URL" --clean --if-exists --no-owner -Z 6 -f "$file.tmp"
gunzip -c "$file.tmp" | tail -n 20 | grep -q 'PostgreSQL database dump complete' || { echo "backup: ไฟล์ไม่สมบูรณ์" >&2; exit 1; }
mv "$file.tmp" "$file"

ls -1r /backups/"$kind"-*.sql.gz | tail -n +5 | xargs -r rm -f
echo "backup: สำเร็จ $(basename "$file") ($(du -h "$file" | cut -f1))"
