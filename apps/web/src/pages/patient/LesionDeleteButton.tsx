import { Button, Popconfirm } from 'antd';
import { apiClient } from '../../api';
import { useLesionMutation } from '../../clinical/lesions-api';
import { useRunAction } from '../../components/crud/use-run-action';

export function LesionDeleteButton({
  path,
  label,
  description,
  onDeleted,
}: {
  path: string;
  label: string;
  description: string;
  onDeleted?: () => void;
}) {
  const remove = useLesionMutation(() => apiClient.delete(path));
  const run = useRunAction();
  async function confirm() {
    if (await run(() => remove.mutateAsync(), 'Đã xoá')) onDeleted?.();
  }
  return (
    <Popconfirm
      title={`${label}?`}
      description={description}
      okText="Xoá"
      cancelText="Quay lại"
      okButtonProps={{ danger: true }}
      onConfirm={confirm}
    >
      <Button size="small" danger loading={remove.isPending}>
        {label}
      </Button>
    </Popconfirm>
  );
}
