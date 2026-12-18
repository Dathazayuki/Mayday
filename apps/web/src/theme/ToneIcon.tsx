import type { ReactNode } from 'react';
import type { StatusTone } from './StatusBadge';

/** Icon đặt trong ô bo góc nền nhạt theo "tông" (cùng bộ tông với StatusBadge). Chỉ trang trí: aria-hidden. */
export function ToneIcon({
  tone = 'primary',
  size = 'md',
  children,
}: {
  tone?: StatusTone;
  size?: 'sm' | 'md' | 'lg';
  children: ReactNode;
}) {
  return (
    <span className={`dm-tone-icon dm-tone-icon--${tone} dm-tone-icon--${size}`} aria-hidden="true">
      {children}
    </span>
  );
}
