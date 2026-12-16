#!/usr/bin/env bash
# รันบน server โดย Jenkins ผ่าน SSH (ผูกไว้กับกุญแจใน ~/.ssh/authorized_keys จึงสั่งอย่างอื่นไม่ได้)
# รับเลข commit ที่ทดสอบผ่าน → ดึงโค้ดของ commit นั้น → build → เปิดเว็บ; เปิดไม่ขึ้นจะกลับไปใช้ image เดิม
# รันเองได้: scripts/deploy.sh <เลข commit เต็ม 40 ตัว>
set -euo pipefail

fail() { echo "deploy: $*" >&2; exit 1; }

# อยู่ในฟังก์ชันทั้งหมด เพราะ git อาจเปลี่ยนไฟล์นี้ระหว่างที่กำลังรัน
main() {
  local commit="${SSH_ORIGINAL_COMMAND:-${1:-}}"
  [[ "$commit" =~ ^[0-9a-f]{40}$ ]] || fail "ต้องส่งเลข commit เต็ม 40 ตัว"

  cd "$(dirname "$(readlink -f "$0")")/.."
  exec 9<.git
  flock -n 9 || fail "มี deploy อื่นกำลังทำงานอยู่"

  [ "$(git symbolic-ref --short HEAD)" = main ] || fail "โฟลเดอร์นี้ไม่ได้อยู่ที่ branch main"
  git diff --quiet HEAD || fail "มีไฟล์ถูกแก้บน server ค้างไว้ (ดูด้วย git status) ย้ายไปแก้ในโปรเจกต์แล้ว push แทน"

  git fetch --quiet origin main
  git merge-base --is-ancestor "$commit" origin/main || fail "commit นี้ไม่ได้อยู่ใน main"
  git merge --quiet --ff-only "$commit"
  [ "$(git rev-parse HEAD)" = "$commit" ] || fail "server ใช้โค้ดที่ใหม่กว่า commit นี้อยู่แล้ว"

  # จำ image ที่รันอยู่ไว้ เผื่อตัวใหม่เปิดไม่ขึ้น
  local container name="" old=""
  container="$(docker compose ps -q app)"
  if [ -n "$container" ]; then
    name="$(docker inspect -f '{{.Config.Image}}' "$container")"
    old="$(docker inspect -f '{{.Image}}' "$container")"
  fi

  docker compose build app
  if ! docker compose up -d --wait --wait-timeout 180; then
    docker compose logs --tail 30 app >&2 || true
    [ -n "$old" ] || fail "เว็บเปิดไม่ขึ้น และไม่มีเวอร์ชันเดิมให้กลับไปใช้"
    docker tag "$old" "$name"
    docker compose up -d --wait --wait-timeout 180 || fail "เว็บเปิดไม่ขึ้น และกลับไปเวอร์ชันเดิมไม่สำเร็จ"
    fail "เวอร์ชันใหม่เปิดไม่ขึ้น กลับไปใช้เวอร์ชันเดิมแล้ว"
  fi
  echo "deploy: สำเร็จ ($commit)"
}

main "$@"
exit
