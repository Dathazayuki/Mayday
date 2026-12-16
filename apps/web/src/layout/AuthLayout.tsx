import { FileTextOutlined, LineChartOutlined, TeamOutlined } from '@ant-design/icons';
import type { ReactNode } from 'react';
import { BrandMark } from './BrandMark';

const HIGHLIGHTS = [
  { icon: FileTextOutlined, text: 'Bệnh án điện tử cho mày đay cấp và mạn tính' },
  { icon: LineChartOutlined, text: 'Theo dõi điểm UAS7 và tổn thương da hằng ngày' },
  { icon: TeamOutlined, text: 'Kết nối bác sĩ, điều dưỡng và bệnh nhân' },
] as const;

/**
 * Khung màn chưa đăng nhập (đăng nhập, quên mật khẩu): nửa trái là khối thương hiệu, nửa phải là form.
 * Màn hẹp (< 992px) ẩn khối thương hiệu, logo hiện ngay trên form.
 */
export function AuthLayout({
  title,
  subtitle,
  footer,
  children,
}: {
  title: string;
  subtitle: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="dm-auth">
      <aside className="dm-auth__brand">
        <BrandMark tone="light" />
        <div className="dm-auth__pitch">
          <h2>Chăm sóc làn da, theo dõi mày đay mỗi ngày</h2>
          <p>Hệ thống quản lý khám bệnh và theo dõi mề đay dành cho phòng khám và bệnh nhân.</p>
          <ul className="dm-auth__highlights">
            {HIGHLIGHTS.map(({ icon: Icon, text }) => (
              <li key={text}>
                <span className="dm-auth__highlight-icon" aria-hidden="true">
                  <Icon />
                </span>
                {text}
              </li>
            ))}
          </ul>
        </div>
        <div className="dm-auth__legal">© 2026 DrMayDay</div>
      </aside>
      <main className="dm-auth__main">
        <div className="dm-auth__form">
          <BrandMark className="dm-auth__logo" />
          <h1 className="dm-auth__title">{title}</h1>
          <p className="dm-auth__sub">{subtitle}</p>
          {children}
          {footer && <div className="dm-auth__footer">{footer}</div>}
        </div>
      </main>
    </div>
  );
}
