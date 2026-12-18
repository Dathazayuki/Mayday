import { HomeOutlined } from '@ant-design/icons';
import { initials } from '@drmayday/shared';
import type { ComponentType } from 'react';
import { NavLink } from 'react-router';
import { useIsAdmin } from '../admin/use-is-admin';
import { useAuth } from '../auth/useAuth';
import { useIsPatient } from '../profile/use-is-patient';
import { BrandMark } from './BrandMark';
import { NAV_GROUPS, PATIENT_NAV } from './menu';

/** Dòng phụ dưới tên người dùng, chỉ từ dữ liệu sẵn có (không gọi thêm API lấy tên vai trò). */
function roleCaption(isAdmin: boolean | undefined, isPatient: boolean | undefined): string | null {
  if (isAdmin === true) return 'Quản trị viên';
  if (isPatient === true) return 'Bệnh nhân';
  if (isAdmin === false && isPatient === false) return 'Nhân viên y tế';
  return null;
}

function SidebarLink({
  to,
  label,
  icon: Icon,
  end,
  onNavigate,
}: {
  to: string;
  label: string;
  icon: ComponentType;
  end?: boolean;
  onNavigate?: () => void;
}) {
  // NavLink tự gắn class "active"; không có `end` thì trang con (/medical-records/5) cũng sáng mục cha.
  return (
    <NavLink to={to} end={end} className="dm-nav" onClick={onNavigate}>
      <Icon />
      <span>{label}</span>
    </NavLink>
  );
}

/** Sidebar kiểu Cendo. `onNavigate`: Drawer ở màn hẹp tự đóng sau khi chọn mục. */
export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { user } = useAuth();
  const isPatient = useIsPatient();
  const isAdmin = useIsAdmin(isPatient === false);
  const groups =
    isPatient === true
      ? [{ label: 'Theo dõi sức khỏe', items: PATIENT_NAV }]
      : NAV_GROUPS.filter(
          (group) =>
            (!group.adminOnly || isAdmin === true) && (!group.staffOnly || isPatient === false),
        );
  const caption = roleCaption(isAdmin, isPatient);

  return (
    <nav className="dm-sidebar" aria-label="Điều hướng chính">
      <BrandMark className="dm-sidebar__logo" />
      <div className="dm-sidebar__sub">Khám &amp; điều trị mày đay</div>
      <SidebarLink
        to="/"
        end
        label={isPatient ? 'Trang chủ' : 'Tổng quan'}
        icon={HomeOutlined}
        onNavigate={onNavigate}
      />
      {groups.map((group) => (
        <div key={group.label}>
          <div className="dm-sidebar__group">{group.label}</div>
          {group.items.map((item) => (
            <SidebarLink
              key={item.key}
              to={item.key}
              label={item.label}
              icon={item.icon}
              onNavigate={onNavigate}
            />
          ))}
        </div>
      ))}
      <div className="dm-sidebar__me">
        <span className="dm-avatar dm-avatar--brand" aria-hidden="true">
          {initials(user?.full_name)}
        </span>
        <span className="dm-sidebar__who">
          <span className="dm-sidebar__name">{user?.full_name}</span>
          {caption && <span className="dm-sidebar__role">{caption}</span>}
        </span>
      </div>
    </nav>
  );
}
