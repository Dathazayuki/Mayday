import type { ReactNode } from 'react';
import { Brand } from './Brand';
import { Panel } from './Panel';
import '../pages/account.css';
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
    <main className="dm-login">
      <Panel className="dm-login__card">
        <Brand />
        <h1>{title}</h1>
        <p className="dm-login__sub">{subtitle}</p>
        {children}
        {footer && <div className="dm-login__help">{footer}</div>}
      </Panel>
    </main>
  );
}
