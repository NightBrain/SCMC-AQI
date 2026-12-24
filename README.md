# SCMC-AQI

หน้าแสดงคุณภาพอากาศ (AQI) และอุณหภูมิของสถานี CMU AQM Station สร้างด้วย Next.js และรันด้วย Docker

| URL | หน้า |
|---|---|
| `/` | จอ signage แสดง AQI + อุณหภูมิ |
| `/detail` | dashboard รายละเอียด (มลพิษ, สภาพอากาศ, กราฟ 24 ชม., สลับธีมสว่าง/มืด) |
| `/api/air` | ข้อมูลของสถานี (server เรียกต้นทางให้ แล้ว cache ไว้ 5 นาที และ nginx เก็บคำตอบไว้อีก 5 วินาทีต่อสถานี) พร้อม config จากหลังบ้าน; `?station=<slug>` เลือกสถานี |
| `/map` | แผนที่สถานีในหลังบ้าน และสถานี DustBoy ทั้งหมด (จุดสีเล็ก) เมื่อตั้ง `DUSTBOY_API_KEY` |
| `/calendar`, `/s/<slug>/calendar` | ปฏิทินคุณภาพอากาศรายวัน เลือกสถานีในหลังบ้านจาก dropdown ที่ค้นหาได้ |
| `/api/dustboy` | สถานี DustBoy ทั้งหมดพร้อมค่าล่าสุด (server ดึงจาก CCDC มช. เบื้องหลังชั่วโมงละครั้งที่นาทีที่ 10 แล้วแจกจากแคช ต้นทางล่มใช้ค่าเดิมได้ไม่เกิน 3 ชม.) |
| `/s/<slug>`, `/s/<slug>/detail` | หน้าแรก / หน้ารายละเอียดของสถานีอื่น (`/` และ `/detail` แสดงสถานีหลัก) |
| `/admin/dustboy` | หลังบ้าน: การใช้โควตา API ของ CCDC รายชั่วโมง (10 ครั้ง/ชม. ต่อ key) และผลของแต่ละครั้งที่เรียก |
| `/admin` | หลังบ้าน: จัดการสถานี ระดับ AQI คำแนะนำ และผู้ใช้ (ผู้ใช้แรก `admin` / `scmc2026` สร้างให้เองตอนเริ่มครั้งแรก) |

เบราว์เซอร์เรียกเฉพาะ server ของเราเอง ไม่ใช้ตัวกลางภายนอก (เดิมใช้ `r.jina.ai` / `allorigins`)
ถ้า CMU ล่ม `/api/air` จะส่งค่าล่าสุดที่มีให้ (header `X-Air-Stale: 1`) และตอบ 502 เมื่อไม่เคยได้ข้อมูลเลย

## รันด้วย Docker

```bash
cp .env.example .env   # แล้วใส่ DB_PASSWORD / SESSION_SECRET (ค่าสุ่ม)
docker compose up -d --build
```

compose มี 4 container: `app` (เว็บ Next.js), `scmc-aqi-web` (nginx ที่รับคน), `scmc-aqi-db` (PostgreSQL 17 ของหลังบ้าน เก็บข้อมูลใน volume `pgdata` ไม่เปิด port ออกนอก) และ `scmc-aqi-db-backup` (สำรองฐานข้อมูล)

เปิด `http://<server>:6500/` (หมายเหตุ: Docker เปิด port ผ่าน iptables โดยตรง กฎของ `ufw` อาจไม่มีผล
ถ้าไม่อยากเปิดออกอินเทอร์เน็ต ให้ผูกกับ `127.0.0.1` แล้วให้ reverse proxy รับหน้าด่านแทน)

| ตัวแปร | ค่าเริ่มต้น | ความหมาย |
|---|---|---|
| `HOST_PORT` | `6500` | port ฝั่ง host ที่ nginx (service `web`) รับ แล้วส่งต่อให้ app ที่ port 3000 |
| `MEM_LIMIT` | `256m` | RAM สูงสุด (ไม่ใช้ swap) |
| `CPU_LIMIT` | `1` | CPU สูงสุด (core) |
| `SITE_URL` | (ว่าง) | URL สาธารณะ เช่น `https://air.example.com` ใช้ทำ canonical / sitemap / Open Graph — **ควรตั้งตอน deploy จริง** |
| `DB_PASSWORD` | (ต้องตั้ง) | รหัสของ PostgreSQL ใน service `db` (`openssl rand -hex 24`) ห้ามเปลี่ยนหลังรันครั้งแรก |
| `DATABASE_URL` | service `db` | ใช้ PostgreSQL อื่นแทน เช่น `postgres://scmc:รหัส@host.docker.internal:5432/scmc_aqi` |
| `DB_MEM_LIMIT` / `DB_CPU_LIMIT` | `128m` / `0.25` | เพดานทรัพยากรของ `scmc-aqi-db` |
| `DUSTBOY_API_KEY` | (ว่าง) | key ของ [CCDC Open API](https://open-api.cmuccdc.org) ใช้แสดงสถานี DustBoy ทั้งหมดบน `/map` (เฉพาะตัว key ไม่ต้องมี `Bearer`) |
| `SESSION_SECRET` | (สุ่มทุกครั้งที่เริ่ม) | กุญแจเซ็น cookie ของหลังบ้าน ตั้งเป็นค่าสุ่มยาว ๆ (`openssl rand -hex 32`) ไม่ตั้ง = ต้องล็อกอินใหม่หลัง restart |

ตัวอย่าง: `HOST_PORT=8080 docker compose up -d` — อย่าใช้ port ที่เบราว์เซอร์บล็อก (เช่น 101, 6000, 6665–6669) และ
ตัวแปรให้ตั้งทุกครั้งที่รัน หรือใส่ในไฟล์ `.env` ข้างๆ `docker-compose.yml`

ลิมิตออกแบบไว้สำหรับ server 2 core / 2 GB ที่รันราว 40 container (ดู `docker-compose.yml`)
วัดจริง: ใช้ RAM ราว 48 MiB ตอนว่าง และราว 55 MiB หลังยิงโหลด 450 request

HTTPS / โดเมน: ไม่ได้รวมมาให้ ใช้ reverse proxy ของ server (เช่น Caddy, nginx) ชี้มาที่ port ข้างต้น

> เว็บนี้เคยอยู่บน GitHub Pages ซึ่งรัน Next.js ไม่ได้ จอ signage ที่ชี้ URL เดิมต้องเปลี่ยนไปชี้ URL ของ server ใหม่

## Deploy ด้วย Jenkins

push เข้า `main` → Jenkins (เช็กทุก 1 นาที) build ตรวจชนิดข้อมูล และรันเทสต์ตาม `Dockerfile` → ผ่านแล้วส่ง image เข้า Registry (`10.155.55.16:5000`) แล้วสั่งทาง SSH ให้ `scripts/deploy.sh` บน server ดึง image นั้นไปเปิด
เปลี่ยนรุ่น Node: แก้ใน `Dockerfile` ที่เดียว ไม่ต้องแก้ Jenkins
server ไม่ได้ build เอง เพราะ build ใช้ RAM ราว 1 GB ถ้าทำบน server เล็กที่มีเว็บอื่นอยู่ด้วยจะทำให้ทุกเว็บช้า **อย่ารัน `docker compose up --build` บน server นั้น**
เว็บไม่ดับระหว่าง deploy: เปิด app ตัวใหม่ข้างตัวเก่า ตรวจว่าใช้ได้ แล้วค่อยย้ายคนไป ถ้าตัวใหม่ใช้ไม่ได้ เว็บเดิมทำงานต่อ (ขั้นตอนอยู่ใน `scripts/zero-downtime.sh` ซึ่งใช้ร่วมกันหลายเว็บ ต้นฉบับอยู่ที่ `Jenkins_SCMC/zero-downtime/` ห้ามแก้สำเนาในโปรเจกต์นี้)
ที่ยังดับไม่กี่วินาที: แก้ service `web` ใน `docker-compose.yml` ส่วนการแก้ `db` ต้องมีคนทำบน server เอง deploy จะเตือนใน Discord
ถ้า build หรือเทสต์ไม่ผ่านจะไม่แตะ server `.env` และฐานข้อมูลอยู่บน server ไม่ผ่าน Jenkins
หลัง deploy สำเร็จจะลบ image เก่าของเว็บนี้ และไฟล์ JS/CSS ของรุ่นที่เลิกใช้เกิน 7 วัน ไม่แตะ container, image และ volume ของเว็บอื่น
Jenkins ส่งผลทุก build เป็น card เข้า Discord ด้วย credential `discord-webhook` (Secret text) กับสคริปต์ `discord/notify.php` ในโฟลเดอร์ home ของ Jenkins ซึ่งใช้ร่วมกันทุกเว็บ ถ้าส่งไม่ได้ deploy ยังทำงานตามปกติ

ห้ามแก้ไฟล์ของโปรเจกต์บน server โดยตรง (deploy จะหยุดและแจ้งเตือน) ให้แก้ในเครื่องแล้ว push

ตั้งครั้งแรก:

1. Jenkins: credential `registry-push` (Username with password ของ Registry) และ server ต้อง `docker login 10.155.55.16:5000` ไว้แล้ว
2. server: clone โปรเจกต์ไว้ที่ branch `main` โดยต้อง `git fetch` ได้โดยไม่ถามรหัส แล้วรันในโฟลเดอร์โปรเจกต์

```bash
mkdir -p ~/.ssh && chmod 700 ~/.ssh
ssh-keygen -q -t ed25519 -N '' -C jenkins-c-air-scmc -f ~/jenkins-key
printf '\ncommand="%s/scripts/deploy.sh",restrict %s\n' "$PWD" "$(cat ~/jenkins-key.pub)" >> ~/.ssh/authorized_keys
chmod 600 ~/.ssh/authorized_keys
```

3. Jenkins → Credentials: `c-air-scmc-ssh` (SSH Username with private key: user ของ server และเนื้อไฟล์ `~/jenkins-key`) กับ `c-air-scmc-host` (Secret text: IP ของ server) แล้วลบไฟล์ `~/jenkins-key*` บน server
4. งานใน Jenkins: Pipeline → **Pipeline script from SCM** → Git, branch `*/main`, Script Path `Jenkinsfile` แล้วกด Build Now หนึ่งครั้งเพื่อเริ่มเช็กอัตโนมัติ

## หลังบ้าน (`/admin`)

ผู้ดูแลแก้ได้โดยไม่ต้อง redeploy:

- **สถานี**: เพิ่ม แก้ เปิด/ปิด ตั้งสถานีหลัก แต่ละสถานีมี URL ข้อมูลของตัวเอง (รูปแบบ JSON เดียวกับ API ของ CMU) มีปุ่ม "ทดสอบ URL" ก่อนบันทึก
- **ระดับ AQI**: เพิ่ม/ลบได้ 2–10 ระดับ ตั้งค่าสูงสุด สี หน้าตา ชื่อ และคำอธิบายในกล่องเกณฑ์ (ค่าเริ่มต้น = เกณฑ์ทางการ คพ. มีปุ่มคืนค่า) ใช้กับทุกสถานี
- **คำแนะนำ**: หัวข้อในแถบใต้การ์ด AQI ตั้งได้ 1–3 หัวข้อ (ชื่อ ไอคอน) ข้อความของแต่ละระดับตั้งค่ากลาง และตั้งเฉพาะสถานีได้
- **ผู้ใช้**: เพิ่ม แก้ไข ปิดใช้งาน ตั้งรหัสใหม่ และลบผู้ใช้หลังบ้าน (รหัสผ่านเก็บแบบ hash scrypt)

**การเข้าสู่ระบบ**: ใช้ชื่อผู้ใช้ + รหัสผ่าน ไม่มีรหัสผ่านใน `.env` แล้ว ตอน start ถ้าตาราง `admin_users` ยังว่าง ระบบสร้างผู้ใช้แรกให้เอง คือ `admin` / `scmc2026` (เข้าแล้วเปลี่ยนรหัสในเมนูผู้ใช้ หลังบ้านจะมีป้ายเตือนจนกว่าจะเปลี่ยน)
ผู้ใช้ทุกคนอยู่ในตาราง `admin_users` ถ้าถูกปิดใช้งาน ลบ หรือเปลี่ยนรหัส จะหลุดจากระบบทันที ทุกคนจัดการได้ทุกเมนู (ยังไม่มีการแบ่งสิทธิ์)

ผู้ใช้มี 2 แบบ (เลือกเป็นแท็บตอนเพิ่มผู้ใช้):
- **CMU Account**: ใส่อีเมล @cmu.ac.th ผู้ใช้กดปุ่ม "เข้าสู่ระบบด้วย CMU Account" แล้วล็อกอินที่หน้าของ มช. (ไม่มีรหัสผ่านเก็บในระบบนี้)
  ต้องขอ client จาก มช. (CMU EntraID) ลงทะเบียน redirect URI `https://<โดเมน>/admin/auth/cmu/callback`
  แล้วตั้ง `MICROSOFT_CLIENT_ID` / `MICROSOFT_CLIENT_SECRET` / `MICROSOFT_TENANT_ID` (และ `MICROSOFT_REDIRECT_URI` ถ้าอยู่หลัง reverse proxy) ดู `.env.example`
  บัญชี มช. ที่ไม่ได้ถูกเพิ่มในเมนูผู้ใช้ เข้าไม่ได้
- **ทั่วไป**: ชื่อผู้ใช้ + รหัสผ่านที่ตั้งในหน้าผู้ใช้ (เก็บแบบ hash)

หน้าเว็บรับค่าใหม่ภายในราว 1–5 นาที (จอ signage ได้ค่าใหม่จาก `/api/air` ทุกรอบที่ดึงข้อมูล ไม่ต้องรีโหลด)
การบันทึกทุกครั้งเขียนลง log ของ container (`docker compose logs app | grep '\[admin\]'` ในโฟลเดอร์ของโปรเจกต์ มีเฉพาะตั้งแต่ deploy ครั้งล่าสุด)

### ตั้งฐานข้อมูล

ค่าเริ่มต้นใช้ service `db` ใน `docker-compose.yml` แค่ตั้งค่าใน `.env` (ดู `.env.example`) แล้ว `docker compose up -d`
ตารางและข้อมูลเริ่มต้น (สถานี CMU, เกณฑ์ คพ., คำแนะนำเดิม) สร้างเองครั้งแรก จากนั้นเข้า `http://<server>:6500/admin`

```bash
DB_PASSWORD=ค่าจาก openssl rand -hex 24
SESSION_SECRET=ค่าจาก openssl rand -hex 32
```

### สำรองและกู้คืนฐานข้อมูล

container `scmc-aqi-db-backup` สำรองลงโฟลเดอร์ `backups/` บน server ให้เอง แต่ละแบบเก็บ 4 ไฟล์ล่าสุด

| ไฟล์ | เมื่อไร |
|---|---|
| `weekly-*.sql.gz` | ทุกวันอาทิตย์ 03:00 |
| `before-deploy-*.sql.gz` | ก่อนเปิดเวอร์ชันใหม่ทุกครั้ง ถ้าสำรองไม่สำเร็จจะไม่ deploy |

ไฟล์อยู่บน server เครื่องเดียวกับฐานข้อมูล ถ้าดิสก์เสียจะหายไปด้วย ควรคัดลอกไปเก็บที่อื่นเป็นระยะ

```bash
docker exec scmc-aqi-db-backup ls -lh /backups                               # ดูไฟล์ที่มี
docker exec scmc-aqi-db-backup sh /scripts/backup-db.sh weekly               # สำรองเดี๋ยวนี้
docker cp scmc-aqi-db-backup:/backups/<ชื่อไฟล์> .                            # คัดลอกออกมา
```

กู้คืน (**ข้อมูลปัจจุบันจะถูกแทนด้วยข้อมูลในไฟล์**) หยุดเว็บก่อน แล้วค่อยเปิดกลับ:

```bash
docker compose stop app       # รันในโฟลเดอร์ของโปรเจกต์
docker exec scmc-aqi-db-backup sh -c 'gunzip -c /backups/<ชื่อไฟล์> | psql "$DATABASE_URL" -q -1 -v ON_ERROR_STOP=1'
docker compose start app
```

**ใช้ PostgreSQL ที่มีอยู่แล้วแทน**: สร้าง database กับ user ให้แอป แล้วตั้ง `DATABASE_URL` ใน `.env`
(service `db` ยังถูกสร้างอยู่ ถ้าไม่ใช้ให้ลบออกจาก `docker-compose.yml` พร้อม `depends_on`)

```sql
CREATE USER scmc WITH PASSWORD 'รหัสที่สุ่มมา';
CREATE DATABASE scmc_aqi OWNER scmc;
```

PostgreSQL บนเครื่อง host ต้องรับการเชื่อมต่อจาก Docker ด้วย (`listen_addresses` และ `pg_hba.conf` ให้ subnet ของ Docker เช่น `172.16.0.0/12`)

**ถ้า DB ล่ม**: หน้าเว็บใช้ค่าล่าสุดที่อ่านได้ต่อ (ถ้า process เพิ่งเริ่มและไม่เคยอ่านได้ ใช้ค่าเริ่มต้นจากโค้ด ซึ่งมีแค่สถานี CMU) หลังบ้านจะขึ้นแถบเตือนและบันทึกไม่ได้จนกว่า DB จะกลับมา

**ความปลอดภัย**: ควรเปิด `/admin` ผ่าน HTTPS เท่านั้น (cookie ตั้ง `Secure`) — ทดสอบบนเครื่องตัวเองผ่าน `http://localhost` ได้ใน Chrome/Firefox ลองรหัสผิดได้ 5 ครั้งต่อนาทีต่อ IP

## SEO

แต่ละหน้ามี title, meta description (ใส่ค่า AQI/อุณหภูมิล่าสุดให้อัตโนมัติ ถ้า CMU ไม่ตอบใน 1.5 วินาทีใช้ข้อความคงที่),
canonical, Open Graph, Twitter card, JSON-LD (schema.org) และ `<h1>` หนึ่งตัว รวมทั้ง `/robots.txt` (ห้าม `/api/`) กับ `/sitemap.xml`
URL ในแท็กเหล่านี้มาจาก `SITE_URL` ถ้าไม่ตั้งจะเดาจาก host ของ request — ตั้ง `SITE_URL` เมื่อขึ้นโดเมนจริง
ยังไม่มีรูปสำหรับ Open Graph (`og:image`) ลิงก์ที่แชร์จึงขึ้นเป็นข้อความล้วน

## โครงสร้างหน้าเว็บ (ทำไมไม่ใช้ React ในหน้า)

หน้า `/` และ `/detail` เสิร์ฟ markup เป็น HTML ดิบ และตรรกะของหน้า (ดึงข้อมูล, เวลา, กราฟ) เป็นสคริปต์ ES5 แยก
`public/js/signage.js` / `public/js/dashboard.js` ที่โหลดด้วย `<script src>` ปกติ **ไม่ขึ้นกับ bundle ของ React/Next**
เพื่อให้จอ signage และเบราว์เซอร์ในแอปรุ่นเก่า (LINE / Android WebView) ยังแสดงข้อมูลได้ แม้ bundle ของ Next จะโหลดหรือรันไม่ได้
(มีตัวกันเหนียว: ถ้า script ไม่เริ่มทำงานใน 30 วินาที หน้าจะรีโหลดเอง)

- ต้นฉบับ TypeScript อยู่ที่ `lib/legacy/` — `npm run build:legacy` รวมเป็น ES5 ไว้ที่ `public/js/` (สร้างอัตโนมัติก่อน `dev`/`build`, ไม่ commit)
- HTML ของหน้าไม่ถูก cache ยาว (`force-dynamic`) หลัง redeploy จึงไม่ค้างของเก่า

## พัฒนา

```bash
npm install
npm run dev      # http://localhost:3000
npm test         # unit test (vitest)
npm run build
npm run e2e      # ทดสอบในเบราว์เซอร์จริง (ต้อง build ก่อน): hydration ไม่ล้างข้อมูล, ใช้งานได้แม้ไม่มี bundle ของ Next, ตัวชดเชยฟอนต์นิ่ง, cache header
```

ตั้งค่า `HOST_PORT` / `MEM_LIMIT` / `CPU_LIMIT` ในไฟล์ `.env` ได้ (ไฟล์นี้ไม่ถูกคัดลอกเข้า image)

## ตรวจหน้าตาเทียบกับหน้า HTML เดิม

`scripts/visual-parity.mjs` ถ่ายภาพหน้าเดิมกับหน้าใหม่ 3 ขนาดจอ แล้วเทียบพิกเซล (ต้องต่างกัน < 0.5%)
ไฟล์ HTML เดิมถูกลบแล้ว ดึงกลับมาจาก git ได้:

```bash
mkdir /tmp/legacy && git archive 15045c9 index.html v2 | tar -x -C /tmp/legacy
npx playwright install chromium
npm run build
node scripts/visual-parity.mjs --legacy-dir /tmp/legacy        # เทียบกับ next start
NEXT_URL=http://localhost:6500 node scripts/visual-parity.mjs --legacy-dir /tmp/legacy   # เทียบกับ Docker
```
