'use client';
import { useState } from 'react';
import { createCmuUser, createUser, deleteUser, resetUserPassword, updateUser } from '@/app/admin/actions';
import { displayName, MAX_DISPLAY_NAME, MIN_PASSWORD, type AdminUser } from '@/lib/admin/user-rules';
import ActionForm from './ActionForm';
import Avatar from './Avatar';
import Modal from './Modal';
import { EmptyRow, Pagination, TableToolbar, useTable, type FilterDef } from './table';

const FILTERS: FilterDef<AdminUser>[] = [
  {
    key: 'state',
    label: 'สถานะ',
    options: [
      { value: 'on', label: 'ใช้งาน', test: (u) => u.enabled },
      { value: 'off', label: 'ปิดใช้งาน', test: (u) => !u.enabled },
    ],
  },
  {
    key: 'auth',
    label: 'ประเภท',
    options: [
      { value: 'cmu', label: 'CMU Account', test: (u) => u.auth === 'cmu' },
      { value: 'local', label: 'ทั่วไป', test: (u) => u.auth === 'local' },
    ],
  },
];

function when(iso: string | null): string {
  if (!iso) return 'ยังไม่เคย';
  // จัดรูปแบบเอง (เวลาไทย UTC+7) ให้ server กับเบราว์เซอร์ได้ข้อความเดียวกัน (toLocaleString ต่างกันตาม ICU ทำให้ hydrate ไม่ตรง)
  const d = new Date(new Date(iso).getTime() + 7 * 3600 * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear() + ' ' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()) + ' น.';
}

function PasswordFields() {
  return (
    <>
      <label>
        <span>รหัสผ่าน</span>
        <input type="password" name="password" autoComplete="new-password" minLength={MIN_PASSWORD} required />
        <small className="hint">อย่างน้อย {MIN_PASSWORD} ตัวอักษร</small>
      </label>
      <label>
        <span>ยืนยันรหัสผ่าน</span>
        <input type="password" name="confirm" autoComplete="new-password" minLength={MIN_PASSWORD} required />
      </label>
    </>
  );
}

type Dialog = { kind: 'add'; tab: 'cmu' | 'local' } | { kind: 'edit'; user: AdminUser } | { kind: 'password'; user: AdminUser } | null;

// ตารางผู้ใช้หลังบ้าน: ค้นหา กรองสถานะ แบ่งหน้า เพิ่ม/แก้ไข/ตั้งรหัสใหม่ใน popup และลบ (ถามยืนยันก่อน)
export default function UsersTable({ users, meId, dbReady, cmu }: { users: AdminUser[]; meId: number | null; dbReady: boolean; cmu: { enabled: boolean; domain: string } }) {
  const [dialog, setDialog] = useState<Dialog>(null);
  const close = () => setDialog(null);
  const t = useTable(users, { text: (u) => u.username + ' ' + u.name, filters: FILTERS });
  return (
    <>
      <div className="page-head">
        <h1>ผู้ใช้</h1>
        <button type="button" className="btn btn-primary" onClick={() => setDialog({ kind: 'add', tab: 'cmu' })} disabled={!dbReady}>
          + เพิ่มผู้ใช้
        </button>
      </div>
      <p className="banner banner-info">
        ผู้ใช้ CMU Account เข้าสู่ระบบด้วยบัญชี มช. ผู้ใช้ทั่วไปใช้ชื่อผู้ใช้และรหัสผ่านที่ตั้งในหน้านี้ ทุกคนจัดการได้ทุกเมนู
      </p>
      <div className="card card-table">
        <TableToolbar t={t} placeholder="ค้นหาชื่อผู้ใช้หรือชื่อที่แสดง" />
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>ผู้ใช้</th>
                <th>สถานะ</th>
                <th>เข้าสู่ระบบล่าสุด</th>
                <th aria-label="จัดการ" />
              </tr>
            </thead>
            <tbody>
              {t.rows.length === 0 ? <EmptyRow cols={4} t={t} text={users.length ? 'ไม่พบผู้ใช้ที่ตรงกับเงื่อนไข' : 'ยังไม่มีผู้ใช้ (กด + เพิ่มผู้ใช้)'} /> : null}
              {t.rows.map((u) => {
                const me = u.id === meId;
                return (
                  <tr key={u.id}>
                    <td>
                      <div className="user-cell">
                        <Avatar name={displayName(u)} src={u.avatar} size={36} />
                        <div>
                          {u.name ? <b>{u.name}</b> : <b className="muted-name">{displayName(u)}</b>} {me ? <span className="badge badge-main">คุณ</span> : null}
                          <small className="mono">{u.auth === 'cmu' ? u.username : '@' + u.username}</small>
                          {u.auth === 'cmu' && !u.lastLoginAt ? <small>ชื่อและรูปจะดึงจากบัญชี มช. เมื่อเข้าสู่ระบบครั้งแรก</small> : null}
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className={'badge ' + (u.auth === 'cmu' ? 'badge-cmu' : '')}>{u.auth === 'cmu' ? 'CMU Account' : 'ทั่วไป'}</span>
                      <span className={'badge ' + (u.enabled ? 'badge-on' : 'badge-off')}>{u.enabled ? 'ใช้งาน' : 'ปิดใช้งาน'}</span>
                    </td>
                    <td>{when(u.lastLoginAt)}</td>
                    <td>
                      <div className="actions">
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDialog({ kind: 'edit', user: u })}>
                          แก้ไข
                        </button>
                        {u.auth === 'local' ? (
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDialog({ kind: 'password', user: u })}>
                            ตั้งรหัสใหม่
                          </button>
                        ) : null}
                        {!me ? (
                          <ActionForm
                            action={deleteUser}
                            submit="ลบ"
                            variant="danger"
                            className="inline-form"
                            danger
                            confirm={'ลบผู้ใช้ "' + displayName(u) + '" (' + (u.auth === 'cmu' ? '' : '@') + u.username + ')?'}
                            confirmText="ลบผู้ใช้"
                          >
                            <input type="hidden" name="id" value={u.id} />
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
        <Pagination t={t} unit="ผู้ใช้" />
      </div>

      <Modal open={dialog?.kind === 'add'} onClose={close} title="เพิ่มผู้ใช้">
        {dialog?.kind === 'add' ? (
          <div className="tabs" role="tablist" aria-label="วิธีเข้าสู่ระบบของผู้ใช้ใหม่">
            {(['cmu', 'local'] as const).map((k) => (
              <button
                key={k}
                type="button"
                role="tab"
                id={'tab-' + k}
                aria-selected={dialog.tab === k}
                aria-controls={'panel-' + k}
                onClick={() => setDialog({ kind: 'add', tab: k })}
              >
                {k === 'cmu' ? 'CMU Account' : 'ทั่วไป'}
              </button>
            ))}
          </div>
        ) : null}
        {dialog?.kind === 'add' && dialog.tab === 'cmu' ? (
          <div role="tabpanel" id="panel-cmu" aria-labelledby="tab-cmu">
            <ActionForm action={createCmuUser} submit="เพิ่มผู้ใช้ CMU" className="stack-form" onDone={close} onCancel={close}>
              {!cmu.enabled ? (
                <p className="banner banner-warn">
                  ยังไม่ได้ตั้งค่า Microsoft OAuth (<code>MICROSOFT_CLIENT_ID</code> / <code>MICROSOFT_CLIENT_SECRET</code>) เพิ่มรายชื่อไว้ก่อนได้
                  แต่ปุ่มเข้าสู่ระบบด้วย CMU Account จะขึ้นเมื่อตั้งค่าแล้ว
                </p>
              ) : null}
              <label>
                <span>อีเมล CMU</span>
                <input type="email" name="email" autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder={'firstname.lastname@' + cmu.domain} required autoFocus />
                <small className="hint">ไม่ต้องตั้งรหัสผ่าน ชื่อและรูปโปรไฟล์จะดึงจากบัญชี มช. เมื่อผู้ใช้เข้าสู่ระบบ</small>
              </label>
            </ActionForm>
          </div>
        ) : null}
        {dialog?.kind === 'add' && dialog.tab === 'local' ? (
          <div role="tabpanel" id="panel-local" aria-labelledby="tab-local">
          <ActionForm action={createUser} submit="เพิ่มผู้ใช้" className="stack-form" onDone={close} onCancel={close}>
            <label>
              <span>ชื่อผู้ใช้ (ใช้เข้าสู่ระบบ)</span>
              <input type="text" name="username" autoComplete="off" autoCapitalize="none" spellCheck={false} pattern="[a-z0-9._\-]{3,32}" required />
              <small className="hint">a-z 0-9 . _ - ยาว 3–32 ตัว ตัวพิมพ์เล็ก เช่น somchai.k</small>
            </label>
            <label>
              <span>ชื่อที่แสดง</span>
              <input type="text" name="name" maxLength={MAX_DISPLAY_NAME} required />
            </label>
            <PasswordFields />
          </ActionForm>
          </div>
        ) : null}
      </Modal>

      <Modal open={dialog?.kind === 'edit'} onClose={close} title={dialog?.kind === 'edit' ? 'แก้ไข ' + (dialog.user.auth === 'cmu' ? '' : '@') + dialog.user.username : ''}>
        {dialog?.kind === 'edit' ? (
          <ActionForm action={updateUser} submit="บันทึก" className="stack-form" onDone={close} onCancel={close}>
            <input type="hidden" name="id" value={dialog.user.id} />
            {dialog.user.auth === 'cmu' ? (
              <div className="user-cell">
                <Avatar name={displayName(dialog.user)} src={dialog.user.avatar} size={40} />
                <div>
                  <b>{displayName(dialog.user)}</b>
                  <small>ชื่อและรูปมาจากบัญชี มช. (อัปเดตทุกครั้งที่เข้าสู่ระบบ)</small>
                </div>
              </div>
            ) : (
              <label>
                <span>ชื่อที่แสดง</span>
                <input type="text" name="name" defaultValue={dialog.user.name} maxLength={MAX_DISPLAY_NAME} required />
              </label>
            )}
            <label className="switch">
              <input type="checkbox" role="switch" name="enabled" defaultChecked={dialog.user.enabled} disabled={dialog.user.id === meId} />
              <span>เปิดใช้งาน (ปิด = เข้าสู่ระบบไม่ได้ และหลุดจากระบบทันที)</span>
            </label>
            {dialog.user.id === meId ? (
              <>
                <input type="hidden" name="enabled" value="on" />
                <small className="hint">ปิดใช้งานบัญชีของตัวเองไม่ได้</small>
              </>
            ) : null}
          </ActionForm>
        ) : null}
      </Modal>

      <Modal open={dialog?.kind === 'password'} onClose={close} title={dialog?.kind === 'password' ? 'ตั้งรหัสผ่านใหม่ @' + dialog.user.username : ''}>
        {dialog?.kind === 'password' ? (
          <ActionForm action={resetUserPassword} submit="ตั้งรหัสผ่านใหม่" className="stack-form" onDone={close} onCancel={close}>
            <input type="hidden" name="id" value={dialog.user.id} />
            <p className="hint">ผู้ใช้นี้จะหลุดจากระบบในทุกเครื่อง และต้องเข้าสู่ระบบใหม่ด้วยรหัสใหม่</p>
            <PasswordFields />
          </ActionForm>
        ) : null}
      </Modal>
    </>
  );
}
