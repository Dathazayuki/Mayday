import { InboxOutlined } from '@ant-design/icons';
import type { ReactNode } from 'react';
import { ToneIcon } from '../theme/ToneIcon';

/** Trạng thái trống: icon trong ô màu thương hiệu + tiêu đề + mô tả + thao tác (tuỳ chọn). */
export function EmptyState({
  title,
  description,
  icon = <InboxOutlined />,
  action,
}: {
  title: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="dm-empty">
      <ToneIcon size="lg">{icon}</ToneIcon>
      <div className="dm-empty__title">{title}</div>
      {description && <div className="dm-empty__desc">{description}</div>}
      {action && <div className="dm-empty__action">{action}</div>}
    </div>
  );
}
