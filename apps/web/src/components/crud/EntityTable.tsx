import { Table, type TableProps } from 'antd';
import './entity-table.css';

/** Bảng danh sách của trang quản trị: khoá theo `rowKey` (mặc định `id`); mặc định không phân trang (API trả cả mảng). */
export function EntityTable<T extends object>({
  data,
  loading,
  columns,
  className,
  pagination = false,
  onRowClick,
  emptyText,
  rowKey = 'id' as keyof T & string,
}: {
  data: T[] | undefined;
  loading: boolean;
  columns: TableProps<T>['columns'];
  className?: string;
  /** Trường khoá của dòng; bản ghi không có `id` phải chỉ rõ. */
  rowKey?: keyof T & string;
  /** Phân trang phía server do trang tự quản (current/pageSize/total/onChange). */
  pagination?: TableProps<T>['pagination'];
  /** Bấm hoặc Enter vào dòng; nút trong ô thao tác phải tự chặn nổi bọt sự kiện. */
  onRowClick?: (row: T) => void;
  /** Chữ khi không có dòng; mặc định của antd nếu bỏ trống. */
  emptyText?: string;
}) {
  const classes = ['dm-table', (columns?.length ?? 0) >= 6 && 'dm-table-wide', className];
  // Trên màn hẹp, tiêu đề được lặp cạnh giá trị để không phải cuộn ngang.
  const labelledColumns = columns?.map((column) => ({
    ...column,
    onCell: (row: T, index?: number) => ({
      ...column.onCell?.(row, index),
      'data-label': typeof column.title === 'string' ? column.title : undefined,
    }),
  }));

  return (
    <Table<T>
      className={classes.filter(Boolean).join(' ')}
      tableLayout="fixed"
      rowKey={rowKey}
      loading={loading}
      dataSource={data ?? []}
      pagination={
        pagination && {
          showLessItems: true,
          showTotal: (total, [start, end]) => `${start}–${end} / ${total}`,
          ...pagination,
        }
      }
      columns={labelledColumns}
      locale={emptyText ? { emptyText } : undefined}
      onRow={
        onRowClick
          ? (row) => ({
              onClick: () => onRowClick(row),
              // Dòng bấm được cũng phải mở được bằng bàn phím.
              tabIndex: 0,
              role: 'link',
              onKeyDown: (event) => {
                if (event.key === 'Enter' && event.target === event.currentTarget) onRowClick(row);
              },
              style: { cursor: 'pointer' },
            })
          : undefined
      }
    />
  );
}
