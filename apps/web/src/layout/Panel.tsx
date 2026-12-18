import { Card, type CardProps } from 'antd';
import type { ReactNode } from 'react';
import { ToneIcon } from '../theme/ToneIcon';

/**
 * Thẻ nội dung (bo 16, viền nhạt, bóng mềm). `flush`: bỏ đệm thân để bảng sát mép thẻ. `icon`: icon nhỏ
 * trong ô màu thương hiệu đứng trước tiêu đề.
 */
export function Panel({
  flush,
  icon,
  title,
  className,
  ...props
}: CardProps & { flush?: boolean; icon?: ReactNode }) {
  const classes = ['dm-panel', flush && 'dm-panel--flush', className].filter(Boolean).join(' ');
  const heading =
    icon && title ? (
      <span className="dm-panel__title">
        <ToneIcon size="sm">{icon}</ToneIcon>
        {title}
      </span>
    ) : (
      title
    );
  return <Card {...props} title={heading} className={classes} />;
}

/** Hàng bộ lọc/tìm kiếm ở đầu một Panel flush. */
export function PanelToolbar({ children }: { children: ReactNode }) {
  return <div className="dm-panel__toolbar">{children}</div>;
}
