// รันครั้งเดียวตอน server เริ่ม: สร้างผู้ใช้แรกของหลังบ้าน (ถ้ายังไม่มีผู้ใช้) และเปิดตัวเก็บค่ารายวันของทุกสถานี
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { ensureFirstUserOnce } = await import('./lib/admin/seed');
    void ensureFirstUserOnce();
    const { startCollector } = await import('./lib/history/collector');
    startCollector();
  }
}
