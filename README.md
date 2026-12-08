# SCMC-AQI

หน้าแสดงคุณภาพอากาศ (AQI) และอุณหภูมิของสถานี CMU AQM Station สร้างด้วย Next.js และรันด้วย Docker

| URL | หน้า |
|---|---|
| `/` | จอ signage แสดง AQI + อุณหภูมิ |
| `/detail` | dashboard รายละเอียด (มลพิษ, สภาพอากาศ, กราฟ 24 ชม., สลับธีมสว่าง/มืด) |
| `/api/air` | ข้อมูลของสถานี (server เรียกต้นทางให้ แล้ว cache ไว้ 5 นาที) พร้อม config จากหลังบ้าน; `?station=<slug>` เลือกสถานี |
| `/s/<slug>`, `/s/<slug>/detail` | หน้าแรก / หน้ารายละเอียดของสถานีอื่น (`/` และ `/detail` แสดงสถานีหลัก) |
| `/admin` | หลังบ้าน: จัดการสถานี ระดับ AQI และคำแนะนำ (ต้องตั้ง `ADMIN_PASSWORD`) |

เบราว์เซอร์เรียกเฉพาะ server ของเราเอง ไม่ใช้ตัวกลางภายนอก (เดิมใช้ `r.jina.ai` / `allorigins`)
ถ้า CMU ล่ม `/api/air` จะส่งค่าล่าสุดที่มีให้ (header `X-Air-Stale: 1`) และตอบ 502 เมื่อไม่เคยได้ข้อมูลเลย

## รันด้วย Docker

```bash
docker compose up -d --build
```

เปิด `http://<server>:6500/` (หมายเหตุ: Docker เปิด port ผ่าน iptables โดยตรง กฎของ `ufw` อาจไม่มีผล
ถ้าไม่อยากเปิดออกอินเทอร์เน็ต ให้ผูกกับ `127.0.0.1` แล้วให้ reverse proxy รับหน้าด่านแทน)

| ตัวแปร | ค่าเริ่มต้น | ความหมาย |
|---|---|---|
| `HOST_PORT` | `6500` | port ฝั่ง host (ใน container ใช้ 3000) |
| `MEM_LIMIT` | `192m` | RAM สูงสุด (ไม่ใช้ swap) |
| `CPU_LIMIT` | `0.25` | CPU สูงสุด (core) |
| `SITE_URL` | (ว่าง) | URL สาธารณะ เช่น `https://air.example.com` ใช้ทำ canonical / sitemap / Open Graph — **ควรตั้งตอน deploy จริง** |
| `DATABASE_URL` | (ว่าง) | PostgreSQL ของหลังบ้าน เช่น `postgres://scmc:รหัส@host.docker.internal:5432/scmc_aqi` ไม่ตั้ง = ใช้ค่าในโค้ด แก้ในหลังบ้านไม่ได้ |
| `ADMIN_PASSWORD` | (ว่าง) | รหัสผ่านเข้า `/admin` ไม่ตั้ง = ปิดหลังบ้าน (ตอบ 404) |
| `SESSION_SECRET` | (สุ่มทุกครั้งที่เริ่ม) | กุญแจเซ็น cookie ของหลังบ้าน ตั้งเป็นค่าสุ่มยาว ๆ (`openssl rand -hex 32`) ไม่ตั้ง = ต้องล็อกอินใหม่หลัง restart |

ตัวอย่าง: `HOST_PORT=8080 docker compose up -d` — อย่าใช้ port ที่เบราว์เซอร์บล็อก (เช่น 101, 6000, 6665–6669) และ
ตัวแปรให้ตั้งทุกครั้งที่รัน หรือใส่ในไฟล์ `.env` ข้างๆ `docker-compose.yml`

ลิมิตออกแบบไว้สำหรับ server 2 core / 2 GB ที่รันราว 40 container (ดู `docker-compose.yml`)
วัดจริง: ใช้ RAM ราว 48 MiB ตอนว่าง และราว 55 MiB หลังยิงโหลด 450 request

HTTPS / โดเมน: ไม่ได้รวมมาให้ ใช้ reverse proxy ของ server (เช่น Caddy, nginx) ชี้มาที่ port ข้างต้น

> เว็บนี้เคยอยู่บน GitHub Pages ซึ่งรัน Next.js ไม่ได้ จอ signage ที่ชี้ URL เดิมต้องเปลี่ยนไปชี้ URL ของ server ใหม่

## หลังบ้าน (`/admin`)

ผู้ดูแลแก้ได้โดยไม่ต้อง redeploy:

- **สถานี**: เพิ่ม แก้ เปิด/ปิด ตั้งสถานีหลัก แต่ละสถานีมี URL ข้อมูลของตัวเอง (รูปแบบ JSON เดียวกับ API ของ CMU) มีปุ่ม "ทดสอบ URL" ก่อนบันทึก
- **ระดับ AQI**: ค่าสูงสุด สี และชื่อของ 5 ระดับ (ค่าเริ่มต้น = เกณฑ์ทางการ คพ. มีปุ่มคืนค่า) ใช้กับทุกสถานี
- **คำแนะนำ**: กิจกรรมกลางแจ้ง / หน้ากากอนามัย / การระบายอากาศ ของแต่ละระดับ ตั้งค่ากลาง และตั้งเฉพาะสถานีได้

หน้าเว็บรับค่าใหม่ภายในราว 1–5 นาที (จอ signage ได้ค่าใหม่จาก `/api/air` ทุกรอบที่ดึงข้อมูล ไม่ต้องรีโหลด)
การบันทึกทุกครั้งเขียนลง log ของ container (`docker logs scmc-aqi | grep '\[admin\]'`)

### ตั้งฐานข้อมูล

ใช้ PostgreSQL ที่มีอยู่ สร้าง database กับ user ให้แอป (ตารางแอปสร้างเองครั้งแรกที่ใช้):

```sql
CREATE USER scmc WITH PASSWORD 'รหัสที่สุ่มมา';
CREATE DATABASE scmc_aqi OWNER scmc;
```

ตั้งใน `.env` ข้าง `docker-compose.yml` แล้ว `docker compose up -d`:

```bash
DATABASE_URL=postgres://scmc:รหัสที่สุ่มมา@host.docker.internal:5432/scmc_aqi
ADMIN_PASSWORD=รหัสเข้าหลังบ้าน
SESSION_SECRET=ค่าจาก openssl rand -hex 32
```

PostgreSQL บนเครื่อง host ต้องรับการเชื่อมต่อจาก Docker ด้วย (`listen_addresses` และ `pg_hba.conf` ให้ subnet ของ Docker เช่น `172.16.0.0/12`)

**ถ้า DB ล่ม**: หน้าเว็บใช้ค่าล่าสุดที่อ่านได้ต่อ (ถ้า process เพิ่งเริ่มและไม่เคยอ่านได้ ใช้ค่าเริ่มต้นจากโค้ด ซึ่งมีแค่สถานี CMU) หลังบ้านจะขึ้นแถบเตือนและบันทึกไม่ได้จนกว่า DB จะกลับมา

**ความปลอดภัย**: ควรเปิด `/admin` ผ่าน HTTPS เท่านั้น (cookie ตั้ง `Secure`) ลองรหัสผิดได้ 5 ครั้งต่อนาทีต่อ IP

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
