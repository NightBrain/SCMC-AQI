#!/usr/bin/env bash
# วิธี deploy ก่อนมี scripts/zero-downtime.sh: ปิด app ตัวเก่าแล้วเปิดตัวใหม่ เว็บดับชั่วครู่
# scripts/deploy.sh เรียกไฟล์นี้เองเมื่อ commit ที่จะขึ้นยังใช้ docker-compose.yml แบบเก่า (ไม่มี .deploy/nginx)
# เช่น ตอน revert กลับไปวิธีเดิม เมื่อไม่ต้องกลับไปแล้วลบไฟล์นี้ได้
set -euo pipefail

# เขียนตายตัวไว้ที่นี่ กุญแจของ Jenkins จึงสั่งให้ดึง image จากที่อื่นไม่ได้
image=10.155.55.16:5000/scmc-aqi

fail() { echo "deploy: $*" >&2; exit 1; }

# อยู่ในฟังก์ชันทั้งหมด เพราะ git อาจเปลี่ยนไฟล์นี้ระหว่างที่กำลังรัน
main() {
  local request="${SSH_ORIGINAL_COMMAND:-${1:-}}"
  [[ "$request" =~ ^image\ ([0-9a-f]{40})\ (sha256:[0-9a-f]{64})$ ]] \
    || fail "คำสั่งต้องเป็น image <เลข commit เต็ม 40 ตัว> <digest>"
  local commit="${BASH_REMATCH[1]}" digest="${BASH_REMATCH[2]}"

  cd "$(dirname "$(readlink -f "$0")")/.."
  exec 9<.git
  flock -n 9 || fail "มี deploy อื่นกำลังทำงานอยู่"

  [ "$(git symbolic-ref --short HEAD)" = main ] || fail "โฟลเดอร์นี้ไม่ได้อยู่ที่ branch main"
  git diff --quiet HEAD || fail "มีไฟล์ถูกแก้บน server ค้างไว้ (ดูด้วย git status) ย้ายไปแก้ในโปรเจกต์แล้ว push แทน"

  docker pull --quiet "$image@$digest" || fail "ดึง image จาก Registry ไม่ได้ เว็บเดิมยังรันอยู่"

  git fetch --quiet origin main
  git merge-base --is-ancestor "$commit" origin/main || fail "commit นี้ไม่ได้อยู่ใน main"
  git merge --quiet --ff-only "$commit"
  [ "$(git rev-parse HEAD)" = "$commit" ] || fail "server ใช้โค้ดที่ใหม่กว่า commit นี้อยู่แล้ว"

  # ตั้งชื่อสำรองให้ image ที่รันอยู่ เผื่อตัวใหม่เปิดไม่ขึ้น (ถ้าไม่มีชื่อ Docker บางแบบจะลบทิ้งทันทีที่มีตัวใหม่มาแทน)
  local container name="scmc-aqi:latest" previous="" previous_id=""
  container="$(docker compose ps -q app)"
  if [ -n "$container" ]; then
    name="$(docker inspect -f '{{.Config.Image}}' "$container")"
    previous="${name%:*}:previous"
    previous_id="$(docker inspect -f '{{.Image}}' "$container")"
    docker tag "$previous_id" "$previous"
  fi

  docker tag "$image@$digest" "$name"

  # สำรองฐานข้อมูลก่อน เพราะเวอร์ชันใหม่อาจแก้ตาราง ซึ่งย้อนเวอร์ชันเว็บแล้วข้อมูลไม่กลับมา
  if [ -n "$(docker compose ps -q db-backup)" ]; then
    docker compose exec -T db-backup sh /scripts/backup-db.sh before-deploy </dev/null || fail "สำรองฐานข้อมูลไม่สำเร็จ จึงยังไม่เปิดเวอร์ชันใหม่ เว็บเดิมยังรันอยู่"
  fi

  if ! docker compose up -d --no-build --wait --wait-timeout 180; then
    docker compose logs --tail 30 app >&2 || true
    [ -n "$previous" ] || fail "เว็บเปิดไม่ขึ้น และไม่มีเวอร์ชันเดิมให้กลับไปใช้"
    docker tag "$previous" "$name"
    docker compose up -d --no-build --wait --wait-timeout 180 || fail "เว็บเปิดไม่ขึ้น และกลับไปเวอร์ชันเดิมไม่สำเร็จ"
    docker image rm "$image@$digest" >/dev/null 2>&1 || true
    fail "เวอร์ชันใหม่เปิดไม่ขึ้น กลับไปใช้เวอร์ชันเดิมแล้ว"
  fi

  # แก้แค่ docker/nginx.conf compose ไม่สร้าง nginx ใหม่ จึงสั่งอ่านค่าใหม่ทุกครั้ง (ค่าผิด = nginx ใช้ค่าเดิมต่อ เว็บไม่ล่ม)
  if [ -n "$(docker compose ps -q web)" ]; then
    docker compose exec -T web nginx -s reload </dev/null || echo "deploy: nginx อ่านค่าใหม่ไม่ได้ ยังใช้ค่าเดิม (ดู docker compose logs web)" >&2
  fi
  # คืนพื้นที่: image เก่าของเว็บนี้ และ build cache ที่ไม่ได้ใช้เกิน 7 วัน (ลบไม่ได้ก็ไม่ถือว่า deploy พัง)
  # ห้ามใช้ docker system prune / volume prune: server นี้มีเว็บอื่น ของเว็บอื่นที่ปิดไว้จะหายไปด้วย
  if [ -n "$previous" ]; then
    docker image rm "$previous" >/dev/null || true
    # image ที่ดึงมามีชื่อของ Registry ติดอยู่ด้วย ลบแค่ชื่อข้างบนพื้นที่จึงไม่คืน
    if [ "$previous_id" != "$(docker inspect -f '{{.Image}}' "$(docker compose ps -q app)")" ]; then
      docker image rm -f "$previous_id" >/dev/null 2>&1 || true
    fi
  fi
  docker builder prune -f --filter until=168h | tail -1 || true
  echo "deploy: สำเร็จ ($commit)"
}

main "$@"
exit
