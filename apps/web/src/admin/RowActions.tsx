import { Button, Popconfirm } from 'antd';
import type { ReactNode } from 'react';

/** Cột thao tác chuẩn của bảng quản trị: [thao tác thêm], Sửa và Xoá (Popconfirm). */
export function RowActions({
  name,
  onEdit,
  onDelete,
  extra,
  deleteDisabled = false,
}: {
  name: string;
  onEdit: () => void;
  onDelete: () => void;
  /** Nút riêng của từng trang, đặt trước nút Sửa. */
  extra?: ReactNode;
  deleteDisabled?: boolean;
}) {
  return (
    <div className="dm-row-actions">
      {extra}
      <Button size="small" type="text" onClick={onEdit}>
        Sửa
      </Button>
      <Popconfirm
        title="Xoá mục này?"
        description={<span className="dm-remove-name">{name}</span>}
        okText="Xoá"
        cancelText="Huỷ"
        onConfirm={onDelete}
      >
        <Button size="small" type="text" danger disabled={deleteDisabled}>
          Xoá
        </Button>
      </Popconfirm>
    </div>
  );
}
