#!/usr/bin/env bash
# รันบน server โดย Jenkins ผ่าน SSH (ผูกไว้กับกุญแจใน ~/.ssh/authorized_keys จึงสั่งอย่างอื่นไม่ได้ ห้ามย้ายหรือเปลี่ยนชื่อไฟล์นี้)
# เปิดเวอร์ชันใหม่ข้างตัวเก่า ตรวจว่าใช้ได้ แล้วค่อยย้ายคนไป เว็บจึงไม่ดับ ถ้าตัวใหม่ใช้ไม่ได้ เว็บเดิมทำงานต่อ
# ไฟล์นี้มีแค่ค่าของเว็บนี้ ขั้นตอนทั้งหมดอยู่ใน scripts/zero-downtime.sh ซึ่งใช้ร่วมกันหลายเว็บ
# (ต้นฉบับอยู่ที่ Jenkins_SCMC/zero-downtime/core.sh ห้ามแก้สำเนาในโปรเจกต์นี้)
# ไม่ build เว็บบนเครื่องนี้ เพราะใช้ RAM มากจนเว็บอื่นใน server ช้าไปด้วย
# รันเองได้: scripts/deploy.sh "image <เลข commit เต็ม 40 ตัว> sha256:<digest ของ image>"
cd "$(dirname "$(readlink -f "$0")")/.." || exit 1

# เขียนตายตัวไว้ที่นี่ กุญแจของ Jenkins จึงสั่งให้ดึง image จากที่อื่นไม่ได้
zd_images=("app 10.155.55.16:5000/scmc-aqi scmc-aqi app")
zd_proxy=web
# ชื่อตัวแปรและ port ต้องตรงกับ docker/nginx/default.conf
zd_switch=("app aqi_upstream 3000")
# ไม่ใช้ /api/air เพราะต้นทางล่มแล้วตอบ 502 ทั้งที่แอปปกติ
zd_check=(/ /admin/login)
# ไฟล์ JS/CSS ของรุ่นก่อน ๆ เก็บไว้ 7 วันให้คนที่เปิดหน้าค้างอยู่
zd_public=("app /app/.next/static _next/static")
zd_prune_public=(_next/static)
# nginx จำที่อยู่ของ app ไว้ 2 วินาที (resolver valid=2s) ต้องรอให้ลืมตัวที่ปิดแล้วก่อน
zd_settle=5
. scripts/zero-downtime.sh

zd_backup() { compose exec -T db-backup sh /scripts/backup-db.sh before-deploy; }
zd_legacy() { exec bash scripts/deploy-legacy.sh "$1"; }

zd_main "$@"
exit
