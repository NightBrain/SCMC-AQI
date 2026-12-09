import type { SourceKind } from '@/lib/station-source';

// ไอคอนแหล่งข้อมูล (เส้นสี currentColor) ใช้ทั้งตัวเลือกในฟอร์มและป้ายในตาราง
export default function SourceIcon({ kind, size = 18 }: { kind: SourceKind; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {kind === 'cmu' ? (
        <>
          <path d="M12 3 2 8l10 5 10-5z" />
          <path d="M6 10.5V15c0 1.7 2.7 3 6 3s6-1.3 6-3v-4.5" />
        </>
      ) : kind === 'air4thai' ? (
        <>
          <path d="M7 18a4 4 0 0 1-.6-7.95A6 6 0 0 1 18 9.2 4.4 4.4 0 0 1 18.4 18z" />
          <path d="M9 21.5h6" />
        </>
      ) : (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18" />
          <path d="M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z" />
        </>
      )}
    </svg>
  );
}
