import type { AdminUserListItem } from '@drmayday/shared';
import { Button } from 'antd';
import { Link } from 'react-router';

/** Nút riêng của dòng người dùng, đặt trước Sửa/Xoá: Xem và Phân công (nhân viên) hoặc Bệnh án (bệnh nhân). */
export function UserExtraActions({
  user,
  canAssign,
  patient,
  onView,
  onAssign,
}: {
  user: AdminUserListItem;
  canAssign: boolean;
  patient: boolean;
  onView: (user: AdminUserListItem) => void;
  onAssign: (user: AdminUserListItem) => void;
}) {
  return (
    <>
      <Button size="small" type="link" onClick={() => onView(user)}>
        Xem
      </Button>
      {patient && (
        <Link className="dm-user-records" to={`/patients/${user.user_id}?tab=records`}>
          Bệnh án
        </Link>
      )}
      {canAssign && (
        <Button size="small" type="text" onClick={() => onAssign(user)}>
          Phân công
        </Button>
      )}
    </>
  );
}
