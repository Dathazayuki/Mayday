import { isPatientProfile } from '@drmayday/shared';
import { Drawer, Grid } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { Outlet } from 'react-router';
import { useProfile } from '../profile/profile-api';
import { HeaderTools } from './HeaderTools';
import { ShellContext, type ShellContextValue } from './shell-context';
import { Sidebar } from './Sidebar';

const DEFAULT_TITLE = 'DrMayDay – Quản lý bệnh án mày đay';

/** Khung app kiểu Cendo: sidebar cố định bên trái, mỗi trang tự dựng thanh trên bằng <Page>. */
export function AppShell() {
  const [compact, setCompact] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const { data: profile } = useProfile();
  const isWide = Grid.useBreakpoint().lg;
  // Kéo rộng cửa sổ qua 992px thì sidebar cố định hiện lại, đóng drawer để khỏi kẹt overlay.
  if (isWide && navOpen) setNavOpen(false);

  useEffect(() => {
    if (!profile) {
      document.title = DEFAULT_TITLE;
    } else if (isPatientProfile(profile)) {
      document.title = 'DrMayDay – Cổng bệnh nhân';
    } else {
      document.title = 'DrMayDay – Bác sĩ & Quản trị';
    }
    return () => {
      document.title = DEFAULT_TITLE;
    };
  }, [profile]);

  const shell = useMemo<ShellContextValue>(
    () => ({ tools: <HeaderTools />, openNav: () => setNavOpen(true) }),
    [],
  );

  return (
    <div className={compact ? 'dm-shell dm-shell--compact' : 'dm-shell'}>
      <a className="dm-skip" href="#main-content">
        Đến nội dung chính
      </a>
      <aside className="dm-shell__sidebar">
        <Sidebar compact={compact} onToggle={() => setCompact(!compact)} />
      </aside>
      <main id="main-content" tabIndex={-1} className="dm-shell__main">
        <ShellContext.Provider value={shell}>
          <Outlet />
        </ShellContext.Provider>
      </main>
      {/* Màn hẹp (< 992px): sidebar ẩn bằng CSS, mở trong drawer từ nút "Mở menu" của Page. */}
      <Drawer
        placement="left"
        size={260}
        open={navOpen}
        onClose={() => setNavOpen(false)}
        closable={false}
        aria-label="Menu điều hướng"
        styles={{ body: { padding: 0 } }}
      >
        <Sidebar onNavigate={() => setNavOpen(false)} />
      </Drawer>
    </div>
  );
}
