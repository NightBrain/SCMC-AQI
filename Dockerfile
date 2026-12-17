# syntax=docker/dockerfile:1

FROM node:26-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:26-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# next/font/google ดาวน์โหลดฟอนต์ตอน build แล้วฝังไว้ในอิมเมจ (ตอนรันไม่ต้องออกเน็ตไป Google)
RUN npm run build

# Jenkins รันขั้นนี้ก่อน deploy ทุกครั้ง ไม่อยู่ใน image ที่ใช้เปิดเว็บ
FROM build AS test
# ตรวจหลัง build เพราะ Next สร้างชนิดข้อมูลของแต่ละหน้าไว้ใน .next
RUN npx tsc --noEmit
RUN npm test

FROM node:26-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    TZ=Asia/Bangkok
RUN apk add --no-cache tzdata
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
USER node
EXPOSE 3000
CMD ["node", "server.js"]
