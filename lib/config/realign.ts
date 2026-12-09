// จัดข้อมูลที่ผูกกับลำดับระดับ (คำแนะนำ / คำอธิบาย) ให้ตรงกับระดับชุดใหม่ หลังผู้ดูแลเพิ่ม/ลบระดับ
// จับคู่ด้วย id ของระดับ: ระดับเดิมได้ข้อมูลเดิม ระดับใหม่คัดลอกของระดับก่อนหน้า (ให้ผู้ดูแลแก้ต่อ)

export function realign<T>(oldIds: string[], newIds: string[], items: T[], clone: (x: T) => T): T[] {
  const out: T[] = [];
  newIds.forEach((id, i) => {
    const j = oldIds.indexOf(id);
    if (j >= 0 && items[j] !== undefined) out.push(items[j]);
    else out.push(clone(i > 0 ? out[i - 1] : items[0]));
  });
  return out;
}

/** ปรับความยาวให้เท่า n: ตัดส่วนเกิน หรือเติมด้วยสำเนาตัวสุดท้าย (ใช้กับข้อมูลเก่าที่จำนวนไม่ตรง) */
export function fitLength<T>(items: T[], n: number, clone: (x: T) => T): T[] {
  const out = items.slice(0, n);
  while (out.length < n) out.push(clone(out[out.length - 1]));
  return out;
}
