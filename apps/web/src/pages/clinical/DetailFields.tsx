import type { ReactNode } from 'react';
import { EMPTY_VALUE } from '../../lib/format-date';
import './clinical-detail.css';

interface DetailField {
  label: string;
  value: ReactNode;
  wide?: boolean;
}

/** Các cặp nhãn và giá trị luôn đi cùng nhau, kể cả khi lưới đổi số cột. */
export function DetailFields({
  items,
  className = '',
}: {
  items: DetailField[];
  className?: string;
}) {
  return (
    <dl className={`dm-detail-fields ${className}`}>
      {items.map(({ label, value, wide }) => (
        <div key={label} className={wide ? 'dm-detail-fields__wide' : undefined}>
          <dt>{label}</dt>
          <dd className={value === EMPTY_VALUE ? 'dm-detail-fields__empty' : undefined}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
