// รูปโปรไฟล์ผู้ใช้: รูปจากบัญชี CMU ถ้ามี ไม่มีก็ใช้ตัวอักษรแรกของชื่อ
export default function Avatar({ name, src, size = 32 }: { name: string; src?: string | null; size?: number }) {
  const style = { width: size, height: size, fontSize: Math.round(size * 0.44) };
  if (src) return <img className="avatar avatar-img" src={src} alt="" width={size} height={size} style={style} />;
  return (
    <span className="avatar" aria-hidden="true" style={style}>
      {name.trim().charAt(0).toUpperCase() || '?'}
    </span>
  );
}
