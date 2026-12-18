// คำอธิบายที่แสดงในกล่อง popup เมื่อกดปุ่ม i บนการ์ดแต่ละค่าในหน้า /detail
// ช่วงค่าใน levels ต้องตรงกับ POLLUTANT_BANDS (lib/tiers.ts) และ hint ใน dashboard.ts

import { HUM_LEVELS, TEMP_LEVELS } from '../tiers';

export interface InfoLevel {
    range: string;
    text: string;
    color: string;
}

export interface MetricInfo {
    title: string;
    sub: string;
    icon: string;
    color: string;
    /** id ของค่าบนการ์ด (ไม่มี = ไม่แสดงค่าล่าสุด) */
    valId?: string;
    unit?: string;
    sections: Array<{ icon: string; title: string; text: string }>;
    levelsTitle?: string;
    levels?: InfoLevel[];
    note?: string;
}

// เกณฑ์มลพิษใช้สีตามเกณฑ์ดัชนีคุณภาพอากาศ (AQI) ชุดเดียวกับ lib/aqi-levels.ts
var SAFE = '#3BCCFF';
var GOOD = '#92D050';
var MID = '#FFFF00';
var WARN = '#FFA200';
var BAD = '#F04646';
// คำบนการ์ดสภาพอากาศ (ไม่ใช่คุณภาพอากาศ) ใช้สีชุดเดิม
var W_OK = '#10b981';
var W_DRY = '#fbbf24';
var W_HOT = '#f97316';

export var METRIC_INFO: Record<string, MetricInfo> = {
    pm25: {
        title: 'PM2.5', sub: 'ฝุ่นละอองขนาดเล็ก', icon: 'fa-braille', color: '#0ea5e9',
        valId: 'val-pm25', unit: 'µg/m³',
        sections: [
            { icon: 'fa-circle-question', title: 'คืออะไร', text: 'ฝุ่นขนาดไม่เกิน 2.5 ไมครอน เล็กกว่าเส้นผมราว 25 เท่า ขนจมูกกรองไม่ได้ จึงเข้าลึกถึงถุงลมปอดและกระแสเลือด' },
            { icon: 'fa-industry', title: 'มาจากไหน', text: 'ไอเสียรถยนต์ (โดยเฉพาะดีเซล) การเผาในที่โล่ง ไฟป่า และโรงงานอุตสาหกรรม' },
            { icon: 'fa-heart-pulse', title: 'ผลต่อสุขภาพ', text: 'ระคายเคืองทางเดินหายใจ หอบหืดกำเริบ ระยะยาวเพิ่มความเสี่ยงโรคหัวใจ หลอดเลือด และมะเร็งปอด' },
        ],
        levelsTitle: 'เกณฑ์ (µg/m³)',
        levels: [
            { range: '0 – 15', text: 'ดีมาก', color: SAFE },
            { range: '15.1 – 25', text: 'ดี', color: GOOD },
            { range: '25.1 – 37.5', text: 'ปานกลาง', color: MID },
            { range: '37.6 – 75', text: 'เริ่มมีผลกระทบต่อสุขภาพ', color: WARN },
            { range: 'มากกว่า 75', text: 'มีผลกระทบต่อสุขภาพ', color: BAD },
        ],
        note: 'ช่วงค่าอ้างอิงเกณฑ์ PM2.5 ของกรมควบคุมมลพิษ (ซึ่งใช้ค่าเฉลี่ย 24 ชม.) ส่วนค่าบนการ์ดเป็นค่ารายชั่วโมง',
    },
    pm10: {
        title: 'PM10', sub: 'ฝุ่นละอองขนาดใหญ่', icon: 'fa-cloud', color: '#0d9488',
        valId: 'val-pm10', unit: 'µg/m³',
        sections: [
            { icon: 'fa-circle-question', title: 'คืออะไร', text: 'ฝุ่นขนาดไม่เกิน 10 ไมครอน ใหญ่กว่า PM2.5 ส่วนใหญ่ถูกกรองที่จมูกและลำคอ แต่ที่เล็กพอยังเข้าไปถึงหลอดลมและปอดได้' },
            { icon: 'fa-industry', title: 'มาจากไหน', text: 'ฝุ่นจากถนนและงานก่อสร้าง การเผาในที่โล่ง ไอเสียรถยนต์ และกิจกรรมอุตสาหกรรม' },
            { icon: 'fa-heart-pulse', title: 'ผลต่อสุขภาพ', text: 'ระคายเคืองตา จมูก คอ ไอ จาม และทำให้โรคทางเดินหายใจอย่างหอบหืดกำเริบได้ง่ายขึ้น' },
        ],
        levelsTitle: 'เกณฑ์ (µg/m³)',
        levels: [
            { range: '0 – 50', text: 'ดีมาก', color: SAFE },
            { range: '51 – 80', text: 'ดี', color: GOOD },
            { range: '81 – 120', text: 'ปานกลาง', color: MID },
            { range: '121 – 180', text: 'เริ่มมีผลกระทบต่อสุขภาพ', color: WARN },
            { range: 'มากกว่า 180', text: 'มีผลกระทบต่อสุขภาพ', color: BAD },
        ],
        note: 'ช่วงค่าอ้างอิงเกณฑ์ PM10 ของกรมควบคุมมลพิษ (ซึ่งใช้ค่าเฉลี่ย 24 ชม.)',
    },
    o3: {
        title: 'O₃', sub: 'โอโซน', icon: 'fa-sun', color: '#f59e0b',
        valId: 'val-o3', unit: 'ppb',
        sections: [
            { icon: 'fa-circle-question', title: 'คืออะไร', text: 'ก๊าซโอโซนระดับพื้นดิน ไม่ได้ถูกปล่อยออกมาโดยตรง แต่เกิดจากมลพิษอื่นทำปฏิกิริยากับแสงแดด' },
            { icon: 'fa-industry', title: 'มาจากไหน', text: 'ไนโตรเจนออกไซด์และสารอินทรีย์ระเหยง่ายจากรถยนต์และโรงงาน เจอแดดจัด มักสูงช่วงบ่าย' },
            { icon: 'fa-heart-pulse', title: 'ผลต่อสุขภาพ', text: 'ระคายเคืองตา จมูก คอ แน่นหน้าอก ไอ และทำให้ปอดทำงานได้ลดลง โดยเฉพาะตอนออกกำลังกายกลางแจ้ง' },
        ],
        levelsTitle: 'เกณฑ์ (ppb)',
        levels: [
            { range: '0 – 35', text: 'ดีมาก', color: SAFE },
            { range: '36 – 50', text: 'ดี', color: GOOD },
            { range: '51 – 70', text: 'ปานกลาง', color: MID },
            { range: '71 – 120', text: 'เริ่มมีผลกระทบต่อสุขภาพ', color: WARN },
            { range: 'มากกว่า 120', text: 'มีผลกระทบต่อสุขภาพ', color: BAD },
        ],
        note: 'ช่วงค่าอ้างอิงเกณฑ์ O₃ ของกรมควบคุมมลพิษ (ซึ่งใช้ค่าเฉลี่ย 8 ชม.) ส่วนค่าบนการ์ดเป็นค่ารายชั่วโมง',
    },
    co: {
        title: 'CO', sub: 'คาร์บอนมอนอกไซด์', icon: 'fa-car-side', color: '#e11d74',
        valId: 'val-co', unit: 'ppm',
        sections: [
            { icon: 'fa-circle-question', title: 'คืออะไร', text: 'ก๊าซไม่มีสี ไม่มีกลิ่น เกิดจากการเผาไหม้ที่ไม่สมบูรณ์' },
            { icon: 'fa-industry', title: 'มาจากไหน', text: 'ไอเสียรถยนต์ การเผาชีวมวล เตาถ่าน และเครื่องยนต์ที่ทำงานในที่อับ' },
            { icon: 'fa-heart-pulse', title: 'ผลต่อสุขภาพ', text: 'จับกับเลือดแทนออกซิเจน ทำให้ปวดหัว เวียนหัว อ่อนเพลีย ถ้าเข้มข้นสูงในที่ปิดอาจหมดสติได้' },
        ],
        levelsTitle: 'เกณฑ์ (ppm)',
        levels: [
            { range: '0 – 4.4', text: 'ดีมาก', color: SAFE },
            { range: '4.5 – 6.4', text: 'ดี', color: GOOD },
            { range: '6.5 – 9.0', text: 'ปานกลาง', color: MID },
            { range: '9.1 – 30', text: 'เริ่มมีผลกระทบต่อสุขภาพ', color: WARN },
            { range: 'มากกว่า 30', text: 'มีผลกระทบต่อสุขภาพ', color: BAD },
        ],
        note: 'ช่วงค่าอ้างอิงเกณฑ์ CO ของกรมควบคุมมลพิษ (ซึ่งใช้ค่าเฉลี่ย 8 ชม.) ส่วนค่าบนการ์ดเป็นค่ารายชั่วโมง',
    },
    no2: {
        title: 'NO₂', sub: 'ไนโตรเจนไดออกไซด์', icon: 'fa-truck-moving', color: '#9333ea',
        valId: 'val-no2', unit: 'ppb',
        sections: [
            { icon: 'fa-circle-question', title: 'คืออะไร', text: 'ก๊าซสีน้ำตาลแดง กลิ่นฉุน และเป็นสารตั้งต้นของโอโซนกับฝุ่น PM2.5' },
            { icon: 'fa-industry', title: 'มาจากไหน', text: 'ไอเสียรถยนต์ โรงไฟฟ้า และการเผาไหม้ในอุตสาหกรรม มักสูงตามถนนที่การจราจรหนาแน่น' },
            { icon: 'fa-heart-pulse', title: 'ผลต่อสุขภาพ', text: 'ระคายเคืองทางเดินหายใจ หอบหืดกำเริบ และทำให้ปอดติดเชื้อได้ง่ายขึ้น' },
        ],
        levelsTitle: 'เกณฑ์ (ppb)',
        levels: [
            { range: '0 – 60', text: 'ดีมาก', color: SAFE },
            { range: '61 – 106', text: 'ดี', color: GOOD },
            { range: '107 – 170', text: 'ปานกลาง', color: MID },
            { range: '171 – 340', text: 'เริ่มมีผลกระทบต่อสุขภาพ', color: WARN },
            { range: 'มากกว่า 340', text: 'มีผลกระทบต่อสุขภาพ', color: BAD },
        ],
        note: 'ช่วงค่าอ้างอิงเกณฑ์ NO₂ ของกรมควบคุมมลพิษ (ค่าเฉลี่ย 1 ชม.)',
    },
    so2: {
        title: 'SO₂', sub: 'ซัลเฟอร์ไดออกไซด์', icon: 'fa-industry', color: '#65a30d',
        valId: 'val-so2', unit: 'ppb',
        sections: [
            { icon: 'fa-circle-question', title: 'คืออะไร', text: 'ก๊าซไม่มีสี กลิ่นฉุน ละลายน้ำในอากาศแล้วกลายเป็นฝนกรดได้' },
            { icon: 'fa-industry', title: 'มาจากไหน', text: 'การเผาเชื้อเพลิงที่มีกำมะถัน เช่น ถ่านหินและน้ำมันเตา ในโรงไฟฟ้าและโรงงาน' },
            { icon: 'fa-heart-pulse', title: 'ผลต่อสุขภาพ', text: 'ระคายเคืองตาและทางเดินหายใจ ทำให้หลอดลมตีบ ผู้ป่วยหอบหืดไวต่อก๊าซนี้เป็นพิเศษ' },
        ],
        levelsTitle: 'เกณฑ์ (ppb)',
        levels: [
            { range: '0 – 100', text: 'ดีมาก', color: SAFE },
            { range: '101 – 200', text: 'ดี', color: GOOD },
            { range: '201 – 300', text: 'ปานกลาง', color: MID },
            { range: '301 – 400', text: 'เริ่มมีผลกระทบต่อสุขภาพ', color: WARN },
            { range: 'มากกว่า 400', text: 'มีผลกระทบต่อสุขภาพ', color: BAD },
        ],
        note: 'ช่วงค่าอ้างอิงเกณฑ์ SO₂ ของกรมควบคุมมลพิษ (ค่าเฉลี่ย 1 ชม.)',
    },
    temp: {
        title: 'อุณหภูมิ', sub: 'Temperature', icon: 'fa-temperature-half', color: '#ea580c',
        valId: 'val-temp', unit: '°C',
        sections: [
            { icon: 'fa-circle-question', title: 'คืออะไร', text: 'อุณหภูมิอากาศที่วัดได้ที่สถานี หน่วยองศาเซลเซียส' },
            { icon: 'fa-smog', title: 'เกี่ยวกับฝุ่น', text: 'เช้าที่อากาศเย็นและนิ่ง อากาศเย็นจะถูกกดอยู่ใกล้พื้น (ภาวะอุณหภูมิผกผัน) ฝุ่นจึงสะสมได้มาก' },
        ],
        levelsTitle: 'ระดับ',
        levels: TEMP_LEVELS,
    },
    hum: {
        title: 'ความชื้น', sub: 'Relative Humidity', icon: 'fa-droplet', color: '#0aa0c8',
        valId: 'val-hum', unit: '%',
        sections: [
            { icon: 'fa-circle-question', title: 'คืออะไร', text: 'ความชื้นสัมพัทธ์ คือไอน้ำในอากาศเทียบกับปริมาณสูงสุดที่อากาศรับได้ที่อุณหภูมินั้น' },
            { icon: 'fa-person', title: 'ผลต่อร่างกาย', text: 'อากาศแห้งทำให้ผิวและคอแห้ง ระคายเคืองง่าย ส่วนความชื้นสูงทำให้รู้สึกร้อนอบอ้าวกว่าอุณหภูมิจริง' },
        ],
        levelsTitle: 'ระดับ',
        levels: HUM_LEVELS,
    },
    wind_speed: {
        title: 'แรงลม', sub: 'Wind', icon: 'fa-wind', color: '#0aa874',
        valId: 'val-wind', unit: 'm/s',
        sections: [
            { icon: 'fa-circle-question', title: 'คืออะไร', text: 'ความเร็วลมเป็นเมตรต่อวินาที (1 m/s ≈ 3.6 กม./ชม.)' },
            { icon: 'fa-smog', title: 'เกี่ยวกับฝุ่น', text: 'ลมแรงช่วยพัดพาและเจือจางมลพิษ ถ้าลมสงบ (ต่ำกว่าราว 1 m/s) ฝุ่นจะสะสมอยู่ในพื้นที่ได้ง่าย' },
        ],
    },
    press: {
        title: 'ความกดอากาศ', sub: 'Pressure', icon: 'fa-gauge-high', color: '#8450f2',
        valId: 'val-press', unit: 'hPa',
        sections: [
            { icon: 'fa-circle-question', title: 'คืออะไร', text: 'น้ำหนักของอากาศที่กดลงบนพื้น หน่วยเฮกโตปาสคาล ยิ่งสถานีอยู่สูงจากระดับน้ำทะเล ค่ายิ่งต่ำลง' },
            { icon: 'fa-smog', title: 'เกี่ยวกับฝุ่น', text: 'ความกดอากาศสูงมักมากับอากาศเย็น ลมสงบ ฟ้าโปร่ง ฝุ่นจึงสะสมง่าย ส่วนความกดต่ำมักมีเมฆและฝนช่วยชะล้างฝุ่น' },
        ],
    },
    trend: {
        title: 'แนวโน้ม 24 ชั่วโมง', sub: 'วิธีอ่านกราฟ', icon: 'fa-chart-line', color: '#0ea5e9',
        sections: [
            { icon: 'fa-hand-pointer', title: 'เลือกค่า', text: 'กดที่การ์ดค่าใดก็ได้ด้านบนหรือด้านล่าง กราฟจะเปลี่ยนเป็นค่าย้อนหลัง 24 ชม. ของค่านั้น' },
            { icon: 'fa-circle-dot', title: 'จุดบนกราฟ', text: 'แต่ละจุดคือค่ารายชั่วโมง แตะหรือชี้ที่จุดเพื่อดูค่าและเวลา' },
            { icon: 'fa-tag', title: 'ป้ายมุมขวา', text: 'บอกว่ากราฟกำลังแสดงค่าอะไรและใช้หน่วยอะไร' },
        ],
    },
};
