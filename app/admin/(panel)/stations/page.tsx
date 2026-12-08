import Link from 'next/link';
import ActionForm from '@/components/admin/ActionForm';
import StationForm from '@/components/admin/StationForm';
import { getSiteConfig } from '@/lib/config/store';
import { createStation, setDefaultStation } from '../../actions';

export default async function StationsPage() {
  const cfg = await getSiteConfig();
  return (
    <>
      <h1>สถานี</h1>
      <div className="card">
        <table className="table">
          <thead>
            <tr>
              <th>สถานี</th>
              <th>หน้าเว็บ</th>
              <th>สถานะ</th>
              <th aria-label="จัดการ" />
            </tr>
          </thead>
          <tbody>
            {cfg.stations.map((s) => {
              const base = s.isDefault ? '' : '/s/' + s.slug;
              return (
                <tr key={s.id || s.slug}>
                  <td>
                    <b>{s.name}</b>
                    <small className="mono">/s/{s.slug}</small>
                  </td>
                  <td>
                    <a href={base || '/'} target="_blank" rel="noopener">{base || '/'}</a>
                    {' · '}
                    <a href={base + '/detail'} target="_blank" rel="noopener">{base + '/detail'}</a>
                  </td>
                  <td>
                    {s.isDefault ? <span className="badge badge-main">สถานีหลัก</span> : null}
                    <span className={'badge ' + (s.enabled ? 'badge-on' : 'badge-off')}>{s.enabled ? 'เปิด' : 'ปิด'}</span>
                    {s.advice ? <span className="badge">คำแนะนำเฉพาะ</span> : null}
                  </td>
                  <td>
                    <div className="actions">
                    {s.id ? <Link href={'/admin/stations/' + s.id} className="btn btn-secondary btn-sm">แก้ไข</Link> : null}
                    {s.id && !s.isDefault && s.enabled ? (
                      <ActionForm action={setDefaultStation} submit="ตั้งเป็นสถานีหลัก" variant="secondary" className="inline-form"
                        confirm={'ให้หน้า / และ /detail แสดง "' + s.name + '" แทนสถานีหลักเดิม?'}>
                        <input type="hidden" name="id" value={s.id} />
                      </ActionForm>
                    ) : null}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <h2>เพิ่มสถานี</h2>
      <div className="card">
        <StationForm action={createStation} submit="เพิ่มสถานี" />
      </div>
    </>
  );
}
