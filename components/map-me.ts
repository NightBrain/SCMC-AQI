// ตัวการ์ตูน "คุณอยู่ที่นี่" บนหน้าแผนที่: คนตัวเล็กหัวโต (chibi) ดูเป็น 3D ด้วยการไล่แสงเงา
// ท่าทาง (map-me.css): กระโดดดึ๋ง ๆ (ยุบตัวตอนแตะพื้น) เงาที่พื้นหดตามจังหวะ, กะพริบตา, โบกมือ,
// ผมจุกบนหัวส่าย และวงคลื่นที่พื้นกระจายออก — ผู้ที่ตั้งค่าลดการเคลื่อนไหวจะเห็นเป็นภาพนิ่ง
// ขนาด 64×80 จุดยึดหมุดอยู่ที่ใต้เท้า (32, 74)
// ชื่อ class ของแต่ละส่วนต้องตรงกับ map-me.css: me-ring, me-shadow, me-body, me-eyes, me-wave, me-antenna
export const ME_SIZE: [number, number] = [64, 80];
export const ME_ANCHOR: [number, number] = [32, 74];

export const ME_SVG = `<svg class="me-svg" viewBox="0 0 64 80" width="64" height="80" aria-hidden="true">
  <defs>
    <radialGradient id="me-skin-g" cx="0.38" cy="0.35" r="0.75">
      <stop offset="0" stop-color="#ffe9d6"/>
      <stop offset="0.6" stop-color="#ffcfa8"/>
      <stop offset="1" stop-color="#e9a27a"/>
    </radialGradient>
    <linearGradient id="me-hair-g" x1="0" y1="0" x2="0.4" y2="1">
      <stop offset="0" stop-color="#6b4430"/>
      <stop offset="1" stop-color="#2e1b12"/>
    </linearGradient>
    <radialGradient id="me-shirt-g" cx="0.35" cy="0.25" r="0.9">
      <stop offset="0" stop-color="#8ee6ff"/>
      <stop offset="0.55" stop-color="#3bccff"/>
      <stop offset="1" stop-color="#138cc2"/>
    </radialGradient>
    <linearGradient id="me-pants-g" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#475569"/>
      <stop offset="1" stop-color="#1e293b"/>
    </linearGradient>
    <radialGradient id="me-shoe-g" cx="0.35" cy="0.3" r="0.8">
      <stop offset="0" stop-color="#ff9a9a"/>
      <stop offset="1" stop-color="#dc2626"/>
    </radialGradient>
  </defs>
  <ellipse class="me-ring" cx="32" cy="74" rx="22" ry="6"/>
  <ellipse class="me-shadow" cx="32" cy="74" rx="14" ry="3.4"/>
  <g class="me-body">
    <!-- ขา + รองเท้า -->
    <rect x="23.5" y="58" width="7" height="13" rx="3.5" fill="url(#me-pants-g)"/>
    <rect x="33.5" y="58" width="7" height="13" rx="3.5" fill="url(#me-pants-g)"/>
    <ellipse cx="26.5" cy="71.5" rx="5.2" ry="3" fill="url(#me-shoe-g)"/>
    <ellipse cx="37.5" cy="71.5" rx="5.2" ry="3" fill="url(#me-shoe-g)"/>
    <ellipse cx="25" cy="70.4" rx="1.8" ry="0.9" fill="#fff" opacity="0.7"/>
    <ellipse cx="36" cy="70.4" rx="1.8" ry="0.9" fill="#fff" opacity="0.7"/>
    <!-- แขนซ้าย (ห้อยลง) -->
    <path d="M21.5 48 Q15.5 52.5 15 58.5" stroke="#2fb8ee" stroke-width="6" fill="none" stroke-linecap="round"/>
    <circle cx="15" cy="60" r="3.3" fill="url(#me-skin-g)"/>
    <!-- ลำตัว (เสื้อสีธีม) -->
    <path d="M19.5 63 C18.5 52 23 43.5 32 43.5 C41 43.5 45.5 52 44.5 63 Q32 66 19.5 63 Z" fill="url(#me-shirt-g)"/>
    <path d="M27.5 44.2 L32 49 L36.5 44.2" stroke="#fff" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round" opacity="0.9"/>
    <ellipse cx="25" cy="50" rx="2.6" ry="4.5" fill="#fff" opacity="0.28" transform="rotate(20 25 50)"/>
    <!-- แขนขวา (โบกมือ) -->
    <g class="me-wave">
      <path d="M42.5 48 Q49.5 45 51.5 38.5" stroke="#2fb8ee" stroke-width="6" fill="none" stroke-linecap="round"/>
      <circle cx="52" cy="36.5" r="3.5" fill="url(#me-skin-g)"/>
    </g>
    <!-- หู + หัว -->
    <circle cx="16.8" cy="30" r="3.1" fill="url(#me-skin-g)"/>
    <circle cx="47.2" cy="30" r="3.1" fill="url(#me-skin-g)"/>
    <circle cx="32" cy="28" r="16" fill="url(#me-skin-g)"/>
    <!-- ผม + ผมจุก -->
    <g class="me-antenna">
      <path d="M31 13 Q29.5 7 35.5 4.5" stroke="#4a2e20" stroke-width="2.6" fill="none" stroke-linecap="round"/>
    </g>
    <path d="M15.6 29.5 C14.8 17 22 11.2 32 11.2 C42 11.2 49.2 17 48.4 29.5 C46.5 24.5 43.5 21.8 39.5 20.8 C36.5 23.6 29.5 24.6 23.6 22.6 C20.4 24.3 17.6 26.5 15.6 29.5 Z" fill="url(#me-hair-g)"/>
    <ellipse cx="25.5" cy="15.8" rx="5" ry="1.8" fill="#fff" opacity="0.3" transform="rotate(-18 25.5 15.8)"/>
    <!-- หน้า -->
    <g class="me-eyes">
      <ellipse cx="26" cy="31" rx="2.5" ry="3.3" fill="#1e293b"/>
      <ellipse cx="38" cy="31" rx="2.5" ry="3.3" fill="#1e293b"/>
      <circle cx="26.9" cy="29.8" r="1" fill="#fff"/>
      <circle cx="38.9" cy="29.8" r="1" fill="#fff"/>
    </g>
    <ellipse cx="21.8" cy="36" rx="2.8" ry="1.7" fill="#ff7fa8" opacity="0.55"/>
    <ellipse cx="42.2" cy="36" rx="2.8" ry="1.7" fill="#ff7fa8" opacity="0.55"/>
    <path d="M29 37.3 Q32 40.6 35 37.3" stroke="#7c2d12" stroke-width="1.9" fill="none" stroke-linecap="round"/>
  </g>
</svg>`;
