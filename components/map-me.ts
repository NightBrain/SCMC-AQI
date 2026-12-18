// ตัวการ์ตูน "คุณอยู่ที่นี่" บนหน้าแผนที่: น้องแคร์ (มาสคอตเดียวกับผู้ช่วยแชท care-chat)
// หมาขาวหูตั้ง หมวกนิรภัยเหลืองมีโลโก้เขียว ผ้าพันคอฟ้า "SCMC" — ภาพวาดยกมาจาก NomsodMascot.vue (viewBox 0 0 200 252)
// แล้วเติมเงาที่พื้นและวงคลื่นใต้เท้า (viewBox จึงสูง 262)
// ท่าทาง (map-me.css): กระโดดดึ๋ง ๆ เงาที่พื้นหดตามจังหวะ, โบกมือสองข้าง, หูกระดิก, หัวส่าย, กะพริบตา,
// หางกระดิก, ประกายดาววิบวับ และวงคลื่นที่พื้นกระจายออก — ผู้ที่ตั้งค่าลดการเคลื่อนไหวจะเห็นเป็นภาพนิ่ง
// ขนาด 64×84 จุดยึดหมุดอยู่ที่ใต้เท้า (32, 79)
// ชื่อ class ของแต่ละส่วนต้องตรงกับ map-me.css และจุดหมุน transform-origin ใน CSS ใช้หน่วยของ viewBox
export const ME_SIZE: [number, number] = [64, 84];
export const ME_ANCHOR: [number, number] = [32, 79];

export const ME_SVG = `<svg class="me-svg" viewBox="0 0 200 262" width="64" height="84" aria-hidden="true">
  <defs>
    <radialGradient id="me-fur" cx="0.38" cy="0.32" r="0.78">
      <stop offset="0" stop-color="#ffffff"/>
      <stop offset="0.55" stop-color="#fbf8f1"/>
      <stop offset="1" stop-color="#e6dfd4"/>
    </radialGradient>
    <radialGradient id="me-hat" cx="0.34" cy="0.28" r="0.85">
      <stop offset="0" stop-color="#fff9b8"/>
      <stop offset="0.42" stop-color="#ffe620"/>
      <stop offset="1" stop-color="#e8b400"/>
    </radialGradient>
    <radialGradient id="me-pink" cx="0.4" cy="0.35" r="0.75">
      <stop offset="0" stop-color="#f6c4c4"/>
      <stop offset="1" stop-color="#de9595"/>
    </radialGradient>
    <linearGradient id="me-scarf" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#5068dc"/>
      <stop offset="1" stop-color="#2f43b0"/>
    </linearGradient>
    <clipPath id="me-mouth-clip">
      <path d="M89 118 C92 133 108 133 111 118 C106 121 94 121 89 118 Z"/>
    </clipPath>
  </defs>
  <ellipse class="me-ring" cx="100" cy="248" rx="70" ry="16"/>
  <ellipse class="me-shadow" cx="100" cy="248" rx="44" ry="9"/>
  <g class="me-sparkles">
    <path class="me-spark" d="M14 64 Q16 76 28 78 Q16 80 14 92 Q12 80 0 78 Q12 76 14 64 Z"/>
    <path class="me-spark me-spark--late" d="M9 104 Q10 110 16 111 Q10 112 9 118 Q8 112 2 111 Q8 110 9 104 Z"/>
    <path class="me-spark me-spark--mid" d="M188 92 Q190 102 199 104 Q190 106 188 116 Q186 106 177 104 Q186 102 188 92 Z"/>
    <path class="me-spark me-spark--late" d="M24 186 Q25 192 31 193 Q25 194 24 200 Q23 194 17 193 Q23 192 24 186 Z"/>
    <path class="me-spark me-spark--mid" d="M172 186 Q174 195 182 197 Q174 199 172 208 Q170 199 162 197 Q170 195 172 186 Z"/>
  </g>
  <g class="me-body">
    <g class="me-tail">
      <path class="me-outline" d="M132 214 C150 214 160 200 164 186 C168 196 162 222 136 228 Z" fill="url(#me-fur)"/>
    </g>
    <path class="me-outline" d="M70 204 L70 235 Q70 246 83 246 Q96 246 96 235 L96 204 Z" fill="url(#me-fur)"/>
    <path class="me-toe" d="M80 239 L80 245 M87 239 L87 245"/>
    <path class="me-outline" d="M104 204 L104 235 Q104 246 117 246 Q130 246 130 235 L130 204 Z" fill="url(#me-fur)"/>
    <path class="me-toe" d="M113 239 L113 245 M120 239 L120 245"/>
    <path class="me-outline" d="M66 148 C57 172 56 205 63 220 Q80 231 100 229 Q120 231 137 220 C144 205 143 172 134 148 Z" fill="url(#me-fur)"/>
    <ellipse cx="100" cy="203" rx="19" ry="20" fill="#efd4d7"/>
    <path d="M64 151 Q100 161 136 151 Q127 174 100 197 Q73 174 64 151 Z" fill="url(#me-scarf)"/>
    <text class="me-scarf-text" x="100" y="172" text-anchor="middle">SCMC</text>
    <g class="me-head">
      <g class="me-ear me-ear--left">
        <path class="me-outline" d="M42 84 C33 52 25 22 31 8 C42 8 70 30 87 54 Z" fill="url(#me-fur)"/>
        <path d="M45 66 C39 46 35 28 37 18 C46 22 61 35 72 50 Z" fill="#e9a9a9"/>
      </g>
      <g class="me-ear me-ear--right">
        <path class="me-outline" d="M158 84 C167 52 175 22 169 8 C158 8 130 30 113 54 Z" fill="url(#me-fur)"/>
        <path d="M155 66 C161 46 165 28 163 18 C154 22 139 35 128 50 Z" fill="#e9a9a9"/>
      </g>
      <path class="me-outline" d="M40 66 C26 84 17 110 25 131 C34 151 66 158 100 158 C134 158 166 151 175 131 C183 110 174 84 160 66 Z" fill="url(#me-fur)"/>
      <ellipse cx="59" cy="115" rx="12" ry="7.5" fill="#eda7a7" opacity="0.85"/>
      <ellipse cx="141" cy="115" rx="12" ry="7.5" fill="#eda7a7" opacity="0.85"/>
      <g class="me-eye">
        <ellipse cx="72" cy="97" rx="6.5" ry="8" fill="#2a1b17"/>
        <circle cx="74.5" cy="93.5" r="2.4" fill="#fff"/>
        <circle cx="69.5" cy="100.5" r="1.1" fill="#fff" opacity="0.7"/>
      </g>
      <g class="me-eye">
        <ellipse cx="128" cy="97" rx="6.5" ry="8" fill="#2a1b17"/>
        <circle cx="130.5" cy="93.5" r="2.4" fill="#fff"/>
        <circle cx="125.5" cy="100.5" r="1.1" fill="#fff" opacity="0.7"/>
      </g>
      <ellipse cx="100" cy="119" rx="22.5" ry="20" fill="url(#me-pink)"/>
      <path d="M89 118 C92 133 108 133 111 118 C106 121 94 121 89 118 Z" fill="#8b2626"/>
      <ellipse cx="100" cy="129" rx="7" ry="4.5" fill="#e25454" clip-path="url(#me-mouth-clip)"/>
      <path class="me-mouth-line" d="M89 118 C92 133 108 133 111 118" fill="none"/>
      <path class="me-mouth-line" d="M86 115 Q93 121 100 113 Q107 121 114 115" fill="none"/>
      <path d="M89 101 C89 94 111 94 111 101 C111 107 104 112 100 112 C96 112 89 107 89 101 Z" fill="#5e3a30"/>
      <ellipse cx="95.5" cy="99" rx="3.6" ry="1.8" fill="#fff" opacity="0.55"/>
      <path class="me-outline" d="M40 70 C40 30 66 6 100 6 C134 6 160 30 160 70 Z" fill="url(#me-hat)"/>
      <path class="me-line" d="M82 10 Q75 38 78 64" fill="none"/>
      <path class="me-line" d="M118 10 Q125 38 122 64" fill="none"/>
      <ellipse cx="68" cy="30" rx="13" ry="6" fill="#fff" opacity="0.55" transform="rotate(-38 68 30)"/>
      <g fill="none" stroke="#4cb862" stroke-width="3.4" stroke-linecap="round">
        <rect x="88" y="36" width="13" height="8" rx="4" transform="rotate(-24 94.5 40)"/>
        <rect x="99" y="40" width="13" height="8" rx="4" transform="rotate(-24 105.5 44)"/>
      </g>
      <path class="me-outline" d="M33 68 Q100 57 167 68 Q172 77 165 79 Q100 69 35 79 Q28 77 33 68 Z" fill="url(#me-hat)"/>
    </g>
    <g class="me-arm me-arm--left">
      <path class="me-limb-outline" d="M68 172 Q44 166 33 137"/>
      <path class="me-limb-fill" d="M68 172 Q44 166 33 137" stroke="url(#me-fur)"/>
    </g>
    <g class="me-arm me-arm--right">
      <path class="me-limb-outline" d="M132 172 Q156 166 167 137"/>
      <path class="me-limb-fill" d="M132 172 Q156 166 167 137" stroke="url(#me-fur)"/>
    </g>
  </g>
</svg>`;
