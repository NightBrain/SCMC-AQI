'use client';
import { useMemo, useState } from 'react';

// ส่วนร่วมของตารางหลังบ้าน: ช่องค้นหา ตัวกรอง และแบ่งหน้า (ทำฝั่งเบราว์เซอร์ เพราะข้อมูลมีไม่กี่ร้อยแถว)

export type FilterDef<T> = {
  key: string;
  label: string;
  options: Array<{ value: string; label: string; test: (row: T) => boolean }>;
};

const PAGE_SIZES = [10, 25, 50];

// ค้นหาแบบไม่สนตัวพิมพ์ใหญ่-เล็ก และช่องว่างซ้ำ
function norm(s: string): string {
  return s.toLowerCase().replace(/\s+/g, ' ').trim();
}

export function useTable<T>(rows: T[], opts: { text: (row: T) => string; filters?: FilterDef<T>[] }) {
  const [query, setQuery] = useState('');
  const [values, setValues] = useState<Record<string, string>>({});
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);
  const filters = opts.filters ?? [];

  const filtered = useMemo(() => {
    const q = norm(query);
    return rows.filter((r) => {
      if (q && !norm(opts.text(r)).includes(q)) return false;
      for (const f of filters) {
        const v = values[f.key];
        const opt = v ? f.options.find((o) => o.value === v) : null;
        if (opt && !opt.test(r)) return false;
      }
      return true;
    });
    // opts.text / filters เป็นฟังก์ชันคงที่ของแต่ละตาราง
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, query, values]);

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages);
  const start = (current - 1) * pageSize;
  const active = !!query || Object.values(values).some(Boolean);

  return {
    query,
    setQuery: (q: string) => {
      setQuery(q);
      setPage(1);
    },
    values,
    setFilter: (key: string, v: string) => {
      setValues((cur) => ({ ...cur, [key]: v }));
      setPage(1);
    },
    clear: () => {
      setQuery('');
      setValues({});
      setPage(1);
    },
    active,
    filters,
    total: rows.length,
    count: filtered.length,
    rows: filtered.slice(start, start + pageSize),
    page: current,
    pages,
    setPage,
    pageSize,
    setPageSize: (n: number) => {
      setPageSize(n);
      setPage(1);
    },
    start,
  };
}

// UI ของตารางไม่สนชนิดแถว ใช้ได้กับทุกตาราง
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type TableState = ReturnType<typeof useTable<any>>;

export function TableToolbar({ t, placeholder }: { t: TableState; placeholder: string }) {
  return (
    <div className="tbl-toolbar">
      <label className="search">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <span className="sr-only">ค้นหา</span>
        <input type="search" value={t.query} placeholder={placeholder} onChange={(e) => t.setQuery(e.target.value)} />
      </label>
      {t.filters.map((f) => (
        <label key={f.key} className="filter">
          <span className="sr-only">{f.label}</span>
          <select value={t.values[f.key] ?? ''} onChange={(e) => t.setFilter(f.key, e.target.value)} aria-label={f.label}>
            <option value="">{f.label}: ทั้งหมด</option>
            {f.options.map((o) => (
              <option key={o.value} value={o.value}>
                {f.label}: {o.label}
              </option>
            ))}
          </select>
        </label>
      ))}
      {t.active ? (
        <button type="button" className="btn btn-ghost btn-sm" onClick={t.clear}>
          ล้างตัวกรอง
        </button>
      ) : null}
    </div>
  );
}

// เลขหน้าแบบย่อ: 1 … 4 5 6 … 12
function pageList(page: number, pages: number): Array<number | '…'> {
  const out: Array<number | '…'> = [];
  for (let i = 1; i <= pages; i++) {
    if (i === 1 || i === pages || Math.abs(i - page) <= 1) out.push(i);
    else if (out[out.length - 1] !== '…') out.push('…');
  }
  return out;
}

export function Pagination({ t, unit }: { t: TableState; unit: string }) {
  const from = t.count ? t.start + 1 : 0;
  const to = t.start + t.rows.length;
  return (
    <div className="tbl-foot">
      <span className="hint">
        {t.count ? `แสดง ${from}–${to} จาก ${t.count} ${unit}` : `ไม่มี${unit}`}
        {t.count !== t.total ? ` (ทั้งหมด ${t.total})` : ''}
      </span>
      <label className="page-size">
        <span>แถวต่อหน้า</span>
        <select value={t.pageSize} onChange={(e) => t.setPageSize(Number(e.target.value))}>
          {PAGE_SIZES.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <nav className="pager" aria-label="เลือกหน้า">
        <button type="button" onClick={() => t.setPage(t.page - 1)} disabled={t.page <= 1} aria-label="หน้าก่อน">
          ‹
        </button>
        {pageList(t.page, t.pages).map((p, i) =>
          p === '…' ? (
            <span key={'e' + i} className="pager-gap">…</span>
          ) : (
            <button key={p} type="button" className={p === t.page ? 'is-on' : ''} aria-current={p === t.page ? 'page' : undefined} onClick={() => t.setPage(p)}>
              {p}
            </button>
          ),
        )}
        <button type="button" onClick={() => t.setPage(t.page + 1)} disabled={t.page >= t.pages} aria-label="หน้าถัดไป">
          ›
        </button>
      </nav>
    </div>
  );
}

export function EmptyRow({ cols, t, text }: { cols: number; t: TableState; text: string }) {
  return (
    <tr className="empty-row">
      <td colSpan={cols}>
        {text}
        {t.active ? (
          <>
            {' '}
            <button type="button" className="btn btn-ghost btn-sm" onClick={t.clear}>
              ล้างตัวกรอง
            </button>
          </>
        ) : null}
      </td>
    </tr>
  );
}
