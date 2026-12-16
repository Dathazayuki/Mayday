import type { StatusTone } from '../../theme/StatusBadge';

export interface BarListItem {
  key: string;
  label: string;
  value: number;
  tone: StatusTone;
}

/**
 * Biểu đồ thanh ngang có nhãn trực tiếp (tên + số + phần trăm), mỗi thanh một dòng: đọc được không cần
 * chú giải và không dựa vào màu. Rê chuột vào dòng hiện chú thích đầy đủ (title).
 */
export function BarList({ items, unit }: { items: BarListItem[]; unit: string }) {
  const total = items.reduce((sum, item) => sum + item.value, 0);
  const max = Math.max(1, ...items.map((item) => item.value));
  return (
    <ul className="dm-barlist">
      {items.map((item) => {
        const percent = total === 0 ? 0 : Math.round((item.value / total) * 100);
        return (
          <li key={item.key} title={`${item.label}: ${item.value} ${unit} (${percent}%)`}>
            <div className="dm-barlist__head">
              <span className="dm-barlist__label">{item.label}</span>
              <span className="dm-barlist__value">
                <span className="num">{item.value}</span>
                <span className="dm-barlist__percent num">{percent}%</span>
              </span>
            </div>
            <div className="dm-barlist__track">
              <div
                className={`dm-barlist__bar dm-barlist__bar--${item.tone}`}
                style={{ width: `${(item.value / max) * 100}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
