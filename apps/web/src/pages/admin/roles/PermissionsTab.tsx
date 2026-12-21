import { FIELD_LIMITS, type PermissionData } from '@drmayday/shared';
import { Button, Form, Input } from 'antd';
import { EntityFormModal } from '../../../components/crud/EntityFormModal';
import { PlusOutlined } from '@ant-design/icons';
import { useDirectorySearch } from '../use-directory-search';
import { CompactText } from '../../../components/crud/CompactText';
import { EntityTable } from '../../../components/crud/EntityTable';
import { QueryErrorAlert } from '../../../components/crud/QueryErrorAlert';
import {
  useCreatePermission,
  useDeletePermission,
  usePermissions,
  useUpdatePermission,
} from '../../../admin/rbac-api';
import { RowActions } from '../../../admin/RowActions';
import { useEntityModal } from '../../../components/crud/use-entity-modal';
import { useDeleteAction } from '../../../components/crud/use-run-action';

interface PermissionFormValues {
  name: string;
  description?: string;
}

export function PermissionsTab() {
  const { data, error, isPending } = usePermissions();
  const create = useCreatePermission();
  const update = useUpdatePermission();
  const remove = useDeletePermission();
  const deleteRow = useDeleteAction('quyền');
  const modal = useEntityModal<PermissionFormValues, PermissionData>((permission) => ({
    name: permission?.name ?? '',
    description: permission?.description ?? '',
  }));

  const { filtered, control } = useDirectorySearch(
    data,
    'Tìm theo tên quyền hoặc mô tả',
    (permission) => `${permission.name} ${permission.description ?? ''}`,
  );

  return (
    <>
      <QueryErrorAlert error={error} />
      <div className="dm-directory-actions">
        {control}
        <span className="dm-directory-count">{filtered?.length ?? 0} quyền</span>
        <Button type="primary" icon={<PlusOutlined aria-hidden />} onClick={modal.openCreate}>
          Thêm quyền
        </Button>
      </div>
      <EntityTable<PermissionData>
        data={filtered}
        emptyText="Không có quyền phù hợp"
        loading={isPending}
        columns={[
          {
            title: 'Tên quyền',
            dataIndex: 'name',
            className: 'dm-cell-title',
            width: '35%',
            render: (name: string) => <CompactText value={name} />,
          },
          {
            title: 'Mô tả',
            dataIndex: 'description',
            render: (description: string | null) => <CompactText value={description} />,
          },
          {
            title: 'Thao tác',
            className: 'dm-cell-wide',
            width: 132,
            render: (_, row) => (
              <RowActions
                name={row.name}
                onEdit={() => modal.openEdit(row)}
                onDelete={() => deleteRow(() => remove.mutateAsync(row.id))}
              />
            ),
          },
        ]}
      />
      <EntityFormModal<PermissionFormValues, PermissionData>
        modal={modal}
        formName="permission"
        entityName="quyền"
        saving={create.isPending || update.isPending}
        onCreate={(values) =>
          create.mutateAsync({
            name: values.name.trim(),
            description: values.description?.trim() || undefined,
          })
        }
        onUpdate={(permission, values) =>
          update.mutateAsync({
            id: permission.id,
            changes: {
              name: values.name.trim(),
              description: values.description?.trim() || null,
            },
          })
        }
      >
        <Form.Item
          label="Tên quyền"
          name="name"
          rules={[{ required: true, whitespace: true, message: 'Vui lòng nhập tên quyền' }]}
        >
          <Input maxLength={FIELD_LIMITS.permission_name} />
        </Form.Item>
        <Form.Item label="Mô tả" name="description">
          <Input.TextArea rows={3} />
        </Form.Item>
      </EntityFormModal>
    </>
  );
}
