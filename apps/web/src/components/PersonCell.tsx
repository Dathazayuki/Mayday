import { initials } from '@drmayday/shared';
import type { ReactNode } from 'react';

/** Ô "người" trong bảng/thẻ: avatar chữ cái đầu + họ tên, dòng phụ tuỳ chọn (SĐT, vai trò…). */
export function PersonCell({ name, sub }: { name: string; sub?: ReactNode }) {
  return (
    <span className="dm-person">
      <span className="dm-avatar dm-avatar--sm" aria-hidden="true">
        {initials(name)}
      </span>
      <span className="dm-person__text">
        <span className="dm-person__name">{name}</span>
        {sub && <span className="dm-person__sub">{sub}</span>}
      </span>
    </span>
  );
}
