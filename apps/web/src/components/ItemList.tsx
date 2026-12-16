import { Spin } from 'antd';
import type { CSSProperties, Key, ReactNode } from 'react';

/** Danh sách dọc đơn giản (antd List đã deprecated): có trạng thái tải và trạng thái trống. */
export function ItemList<T>({
  items,
  rowKey,
  renderItem,
  loading = false,
  emptyText,
  style,
}: {
  items: readonly T[];
  rowKey: (item: T) => Key;
  renderItem: (item: T) => ReactNode;
  loading?: boolean;
  emptyText: string;
  style?: CSSProperties;
}) {
  return (
    <Spin spinning={loading}>
      <ul className="dm-itemlist" style={style}>
        {items.map((item) => (
          <li key={rowKey(item)} className="dm-itemlist__item">
            {renderItem(item)}
          </li>
        ))}
        {items.length === 0 && !loading && <li className="dm-itemlist__empty">{emptyText}</li>}
      </ul>
    </Spin>
  );
}
