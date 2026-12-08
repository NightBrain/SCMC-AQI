import type { ActionState } from '@/app/admin/actions';

// ผลการบันทึก: ข้อความสำเร็จสีเขียว หรือรายการข้อผิดพลาดสีแดง (role=status / alert ให้โปรแกรมอ่านหน้าจออ่าน)
export default function FormStatus({ state }: { state: ActionState }) {
  if (state.errors && state.errors.length) {
    return (
      <ul className="form-errors" role="alert">
        {state.errors.map((e, i) => (
          <li key={i}>{e}</li>
        ))}
      </ul>
    );
  }
  if (state.ok && state.message) return <p className="form-ok" role="status">{state.message}</p>;
  return null;
}
