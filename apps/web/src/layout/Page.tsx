import { LeftOutlined, MenuOutlined } from '@ant-design/icons';
import { Button } from 'antd';
import type { ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { useIsPatient } from '../profile/use-is-patient';
import { useShell } from './shell-context';

export interface PageProps {
  title: ReactNode;
  subtitle?: ReactNode;
  /** Màn con: link quay về màn cha (VD "‹ Bệnh án"). */
  back?: { to: string; label: string };
  actions?: ReactNode;
  children?: ReactNode;
}

/** Khung một trang: thanh trên (tiêu đề, thao tác, công cụ chung của shell) + vùng nội dung cuộn. */
function PatientTabs() {
  const patient = useIsPatient();
  if (!patient) return null;
  return (
    <nav className="dm-account-tabs" aria-label="Hồ sơ bệnh nhân">
      <NavLink to="/profile">Thông tin tài khoản</NavLink>
      <NavLink to="/medical-records">Bệnh án</NavLink>
      <NavLink to="/uas7">UAS7</NavLink>
    </nav>
  );
}

export function Page({ title, subtitle, back, actions, children }: PageProps) {
  const shell = useShell();
  const { pathname } = useLocation();
  return (
    <div className="dm-page">
      <header className="dm-page__top">
        {shell && (
          <Button
            className="dm-page__menu"
            type="text"
            icon={<MenuOutlined />}
            aria-label="Mở menu"
            onClick={shell.openNav}
          />
        )}
        {back && (
          <Link className="dm-page__back" to={back.to}>
            <LeftOutlined aria-hidden /> {back.label}
          </Link>
        )}
        <div className="dm-page__heading">
          <h1 className="dm-page__title">{title}</h1>
          {subtitle && <div className="dm-page__subtitle">{subtitle}</div>}
        </div>
        {actions && <div className="dm-page__actions">{actions}</div>}
        {shell?.tools}
      </header>
      <div className="dm-page__body">
        {shell && ['/profile', '/medical-records', '/uas7'].includes(pathname) && <PatientTabs />}
        {children}
      </div>
    </div>
  );
}
