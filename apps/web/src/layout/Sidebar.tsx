import {
  CloseOutlined,
  UserOutlined,
  HomeOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  RightOutlined,
} from '@ant-design/icons';
import { Button, Tooltip } from 'antd';
import type { ComponentType } from 'react';
import { NavLink } from 'react-router';
import { useIsAdmin } from '../admin/use-is-admin';
import { useAuth } from '../auth/useAuth';
import { useIsPatient } from '../profile/use-is-patient';
import { Brand } from './Brand';
import { initials } from '@drmayday/shared';
import { NAV_GROUPS, PATIENT_NAV } from './menu';

interface SidebarProps {
  onNavigate?: () => void;
  compact?: boolean;
  onToggle?: () => void;
}

function SidebarLink({
  to,
  label,
  icon: Icon,
  end,
  onNavigate,
  compact,
}: SidebarProps & {
  to: string;
  label: string;
  icon: ComponentType;
  end?: boolean;
}) {
  return (
    <Tooltip placement="right" title={compact ? label : null} trigger={['hover', 'focus']}>
      <NavLink to={to} end={end} className="dm-nav" onClick={onNavigate} aria-label={label}>
        <span aria-hidden="true">
          <Icon />
        </span>
        {!compact && <span>{label}</span>}
      </NavLink>
    </Tooltip>
  );
}

export function Sidebar({ onNavigate, compact = false, onToggle }: SidebarProps) {
  const { user } = useAuth();
  const isPatient = useIsPatient();
  const isAdmin = useIsAdmin(isPatient === false);
  const groups =
    isPatient === true
      ? [
          {
            label: 'Theo dõi sức khỏe',
            items: [
              { key: '/profile', label: 'Thông tin tài khoản', icon: UserOutlined },
              ...PATIENT_NAV,
            ],
          },
        ]
      : NAV_GROUPS.filter(
          (group) =>
            (!group.adminOnly || isAdmin === true) && (!group.staffOnly || isPatient === false),
        );
  const caption =
    isPatient === true
      ? 'Bệnh nhân'
      : isAdmin
        ? 'Quản trị viên'
        : isPatient === false
          ? 'Nhân viên y tế'
          : 'Xem hồ sơ';

  const toggleText = compact ? 'Mở rộng thanh điều hướng' : 'Thu gọn thanh điều hướng';

  return (
    <nav
      className={compact ? 'dm-sidebar dm-sidebar--compact' : 'dm-sidebar'}
      aria-label="Điều hướng chính"
    >
      <div className="dm-sidebar__brand">
        <Brand />
        {onNavigate && (
          <Button
            type="text"
            onClick={onNavigate}
            aria-label="Đóng menu"
            icon={<CloseOutlined />}
          />
        )}
      </div>
      <SidebarLink
        to="/"
        end
        label={isPatient ? 'Trang chủ' : 'Tổng quan'}
        icon={HomeOutlined}
        onNavigate={onNavigate}
        compact={compact}
      />
      {groups.map((group) => (
        <div className="dm-sidebar__section" key={group.label}>
          {!compact && <div className="dm-sidebar__group">{group.label}</div>}
          {group.items.map((item) => (
            <SidebarLink
              key={item.key}
              to={item.key}
              label={item.label}
              icon={item.icon}
              onNavigate={onNavigate}
              compact={compact}
            />
          ))}
        </div>
      ))}
      <div className="dm-sidebar__footer">
        {onToggle && (
          <button
            type="button"
            onClick={onToggle}
            className="dm-nav dm-sidebar__toggle"
            aria-expanded={!compact}
            aria-label={toggleText}
            title={toggleText}
          >
            {compact ? (
              <MenuUnfoldOutlined />
            ) : (
              <>
                <MenuFoldOutlined />
                Thu gọn
              </>
            )}
          </button>
        )}
        <NavLink
          className="dm-sidebar__me"
          to="/profile"
          onClick={onNavigate}
          title={user?.full_name}
          aria-label={`Xem hồ sơ của ${user?.full_name ?? ''}`}
        >
          <span className="dm-avatar" aria-hidden="true">
            {initials(user?.full_name)}
          </span>
          {!compact && (
            <>
              <span className="dm-sidebar__name">
                {user?.full_name}
                <small>{caption}</small>
              </span>
              <RightOutlined aria-hidden />
            </>
          )}
        </NavLink>
      </div>
    </nav>
  );
}
