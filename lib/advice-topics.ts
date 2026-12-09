// หัวข้อคำแนะนำในแถบใต้การ์ด AQI ของหน้า /detail (ตั้งได้ 1–3 หัวข้อในหลังบ้าน)
// ใช้ทั้งฝั่ง server (render markup) และสคริปต์หน้าเว็บ ES5 (สร้างแถบใหม่เมื่อหัวข้อเปลี่ยน) จึงเขียนแบบ var/function
import type { AdviceTopic } from './config/types';

/** ไอคอนที่เลือกได้ (Font Awesome solid) key = ค่าที่เก็บใน DB — เพิ่มได้ แต่ห้ามเปลี่ยน key เดิม */
export var TOPIC_ICONS: Record<string, { fa: string; anim: string; name: string }> = {
    // กิจกรรม
    run: { fa: 'fa-person-running', anim: 'anim-run', name: 'วิ่ง กิจกรรมกลางแจ้ง' },
    walk: { fa: 'fa-person-walking', anim: 'anim-run', name: 'เดิน' },
    bike: { fa: 'fa-person-biking', anim: 'anim-run', name: 'ปั่นจักรยาน' },
    hike: { fa: 'fa-person-hiking', anim: '', name: 'เดินป่า' },
    swim: { fa: 'fa-person-swimming', anim: '', name: 'ว่ายน้ำ' },
    football: { fa: 'fa-futbol', anim: '', name: 'ฟุตบอล กีฬา' },
    basketball: { fa: 'fa-basketball', anim: '', name: 'บาสเกตบอล' },
    volleyball: { fa: 'fa-volleyball', anim: '', name: 'วอลเลย์บอล' },
    gym: { fa: 'fa-dumbbell', anim: '', name: 'ออกกำลังกาย' },
    tent: { fa: 'fa-tent', anim: '', name: 'ตั้งแคมป์' },
    // ป้องกันตัว
    mask: { fa: 'fa-head-side-mask', anim: 'anim-pulse', name: 'หน้ากาก' },
    maskface: { fa: 'fa-mask-face', anim: '', name: 'หน้ากากอนามัย' },
    ventilator: { fa: 'fa-mask-ventilator', anim: '', name: 'หน้ากากออกซิเจน' },
    glasses: { fa: 'fa-glasses', anim: '', name: 'แว่นตา' },
    shirt: { fa: 'fa-shirt', anim: '', name: 'เสื้อผ้า' },
    umbrella: { fa: 'fa-umbrella', anim: '', name: 'ร่ม' },
    shield: { fa: 'fa-shield-heart', anim: '', name: 'ป้องกัน' },
    // บ้าน อาคาร อากาศภายใน
    door: { fa: 'fa-door-open', anim: 'anim-wind', name: 'ประตู' },
    window: { fa: 'fa-house-chimney-window', anim: '', name: 'หน้าต่าง' },
    house: { fa: 'fa-house', anim: 'anim-pulse', name: 'ในบ้าน' },
    bed: { fa: 'fa-bed', anim: '', name: 'พักผ่อน' },
    fan: { fa: 'fa-fan', anim: 'anim-spin-slow', name: 'พัดลม เครื่องฟอกอากาศ' },
    spray: { fa: 'fa-spray-can-sparkles', anim: '', name: 'สเปรย์ ทำความสะอาด' },
    faucet: { fa: 'fa-faucet', anim: '', name: 'ก๊อกน้ำ' },
    school: { fa: 'fa-school', anim: 'anim-pulse', name: 'โรงเรียน' },
    building: { fa: 'fa-building', anim: '', name: 'อาคาร สำนักงาน' },
    city: { fa: 'fa-city', anim: '', name: 'เมือง' },
    shop: { fa: 'fa-shop', anim: '', name: 'ร้านค้า' },
    utensils: { fa: 'fa-utensils', anim: '', name: 'อาหาร ร้านอาหาร' },
    // กลุ่มคน
    child: { fa: 'fa-children', anim: 'anim-pulse', name: 'เด็ก' },
    baby: { fa: 'fa-baby', anim: '', name: 'ทารก' },
    elder: { fa: 'fa-person-cane', anim: '', name: 'ผู้สูงอายุ' },
    pregnant: { fa: 'fa-person-pregnant', anim: '', name: 'หญิงตั้งครรภ์' },
    wheelchair: { fa: 'fa-wheelchair', anim: '', name: 'ผู้ป่วย ผู้พิการ' },
    nurse: { fa: 'fa-user-nurse', anim: '', name: 'บุคลากรการแพทย์' },
    dog: { fa: 'fa-dog', anim: '', name: 'สัตว์เลี้ยง' },
    // สุขภาพ
    lungs: { fa: 'fa-lungs', anim: 'anim-pulse', name: 'ปอด หายใจ' },
    heart: { fa: 'fa-heart-pulse', anim: 'anim-pulse', name: 'หัวใจ สุขภาพ' },
    cough: { fa: 'fa-head-side-cough', anim: '', name: 'ไอ' },
    virus: { fa: 'fa-head-side-virus', anim: '', name: 'ป่วย' },
    eye: { fa: 'fa-eye', anim: '', name: 'ดวงตา' },
    stethoscope: { fa: 'fa-stethoscope', anim: '', name: 'พบแพทย์' },
    hospital: { fa: 'fa-hospital', anim: '', name: 'โรงพยาบาล' },
    medkit: { fa: 'fa-kit-medical', anim: '', name: 'ปฐมพยาบาล' },
    pills: { fa: 'fa-pills', anim: '', name: 'ยา' },
    water: { fa: 'fa-glass-water', anim: '', name: 'ดื่มน้ำ' },
    // อากาศ สิ่งแวดล้อม เดินทาง
    wind: { fa: 'fa-wind', anim: 'anim-wind', name: 'ลม' },
    smog: { fa: 'fa-smog', anim: '', name: 'หมอกควัน' },
    fire: { fa: 'fa-fire', anim: '', name: 'การเผา ไฟ' },
    sun: { fa: 'fa-sun', anim: '', name: 'แดด' },
    cloud: { fa: 'fa-cloud', anim: '', name: 'เมฆ ฝน' },
    temp: { fa: 'fa-temperature-half', anim: '', name: 'อุณหภูมิ' },
    tree: { fa: 'fa-tree', anim: '', name: 'ต้นไม้ สวนสาธารณะ' },
    leaf: { fa: 'fa-leaf', anim: '', name: 'ใบไม้ ธรรมชาติ' },
    industry: { fa: 'fa-industry', anim: '', name: 'โรงงาน' },
    car: { fa: 'fa-car', anim: '', name: 'รถยนต์' },
    bus: { fa: 'fa-bus', anim: '', name: 'รถโดยสาร' },
    motorcycle: { fa: 'fa-motorcycle', anim: '', name: 'จักรยานยนต์' },
    // ทั่วไป
    warn: { fa: 'fa-triangle-exclamation', anim: '', name: 'คำเตือน' },
    info: { fa: 'fa-circle-info', anim: '', name: 'ข้อมูล' },
    bell: { fa: 'fa-bell', anim: '', name: 'แจ้งเตือน' },
    clock: { fa: 'fa-clock', anim: '', name: 'เวลา' }
};

export var DEFAULT_TOPICS: AdviceTopic[] = [
    { id: 'outdoor', title: 'กิจกรรมกลางแจ้ง', icon: 'run' },
    { id: 'mask', title: 'หน้ากากอนามัย', icon: 'mask' },
    { id: 'window', title: 'การระบายอากาศ', icon: 'door' }
];

function esc(t: string): string {
    return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** เนื้อในของ <div class="hero-actions"> (ช่องคำแนะนำตามหัวข้อ ค่าเริ่มต้น "--") */
export function actionsInner(topics: AdviceTopic[]): string {
    var html = '';
    for (var i = 0; i < topics.length; i++) {
        var t = topics[i];
        var ic = TOPIC_ICONS[t.icon] || TOPIC_ICONS.run;
        html += '<div class="act-item"><div class="act-left"><div class="act-icon-wrap" aria-hidden="true"><i class="fa-solid ' + ic.fa + (ic.anim ? ' ' + ic.anim : '') + '"></i></div>'
            + '<span>' + esc(t.title) + '</span></div><div class="act-right" data-topic="' + i + '">--</div></div>';
    }
    return html;
}

/** แถบคำแนะนำทั้งก้อน (ใช้แทนของเดิมใน markup เมื่อหัวข้อไม่ใช่ค่าเริ่มต้น) */
export function actionsHtml(topics: AdviceTopic[]): string {
    return '<div class="hero-actions" style="--n:' + topics.length + '">' + actionsInner(topics) + '</div>';
}

export function sameTopics(a: AdviceTopic[], b: AdviceTopic[]): boolean {
    if (a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) {
        if (a[i].id !== b[i].id || a[i].title !== b[i].title || a[i].icon !== b[i].icon) return false;
    }
    return true;
}
