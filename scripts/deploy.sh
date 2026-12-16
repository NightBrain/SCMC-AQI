#!/usr/bin/env bash
# รันบน server โดย Jenkins ผ่าน SSH (ผูกไว้กับกุญแจใน ~/.ssh/authorized_keys จึงสั่งอย่างอื่นไม่ได้)
# รับเว็บที่ Jenkins build เสร็จแล้ว (tar.gz ทาง stdin) → ใส่ลง image → เปิดเว็บ; เปิดไม่ขึ้นจะกลับไปใช้ image เดิม
# ไม่ build เว็บบนเครื่องนี้ เพราะใช้ RAM มากจนเว็บอื่นใน server ช้าไปด้วย
# รันเองได้: scripts/deploy.sh "release <เลข commit เต็ม 40 ตัว>" < release.tar.gz
set -euo pipefail

fail() { echo "deploy: $*" >&2; exit 1; }

# อยู่ในฟังก์ชันทั้งหมด เพราะ git อาจเปลี่ยนไฟล์นี้ระหว่างที่กำลังรัน
main() {
  local request="${SSH_ORIGINAL_COMMAND:-${1:-}}"
  [[ "$request" =~ ^release\ ([0-9a-f]{40})$ ]] || fail "คำสั่งต้องเป็น release ตามด้วยเลข commit เต็ม 40 ตัว"
  local commit="${BASH_REMATCH[1]}"

  cd "$(dirname "$(readlink -f "$0")")/.."
  exec 9<.git
  flock -n 9 || fail "มี deploy อื่นกำลังทำงานอยู่"

  [ "$(git symbolic-ref --short HEAD)" = main ] || fail "โฟลเดอร์นี้ไม่ได้อยู่ที่ branch main"
  git diff --quiet HEAD || fail "มีไฟล์ถูกแก้บน server ค้างไว้ (ดูด้วย git status) ย้ายไปแก้ในโปรเจกต์แล้ว push แทน"

  release="$(mktemp -d)"
  trap 'rm -rf "$release"' EXIT
  mkdir "$release/app"
  tar -xzf - -C "$release/app" || fail "ไฟล์ที่ส่งมาไม่สมบูรณ์"
  [ -f "$release/app/.next/standalone/server.js" ] || fail "ไฟล์ที่ส่งมาไม่มีเว็บที่ build แล้ว"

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

  # ใช้ขั้น runner ใน Dockerfile แต่เอาไฟล์จาก Jenkins แทนขั้น build (แค่คัดลอกไฟล์ ไม่รัน npm)
  docker buildx build --load --target runner --build-context build="$release" -t "${name:-scmc-aqi:latest}" .
  if ! docker compose up -d --no-build --wait --wait-timeout 180; then
    docker compose logs --tail 30 app >&2 || true
    [ -n "$old" ] || fail "เว็บเปิดไม่ขึ้น และไม่มีเวอร์ชันเดิมให้กลับไปใช้"
    docker tag "$old" "$name"
    docker compose up -d --no-build --wait --wait-timeout 180 || fail "เว็บเปิดไม่ขึ้น และกลับไปเวอร์ชันเดิมไม่สำเร็จ"
    fail "เวอร์ชันใหม่เปิดไม่ขึ้น กลับไปใช้เวอร์ชันเดิมแล้ว"
  fi
  echo "deploy: สำเร็จ ($commit)"
}

main "$@"
exit
