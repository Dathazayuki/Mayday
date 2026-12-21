import { PlusOutlined } from '@ant-design/icons';
import { FIELD_LIMITS, type DepartmentListItem } from '@drmayday/shared';
import { Button, Form, Input, Select } from 'antd';
import { useState } from 'react';
import {
  toNumericId,
  useBranches,
  useCreateDepartment,
  useDeleteDepartment,
  useDepartments,
  useUpdateDepartment,
} from '../../../admin/facilities-api';
import { RowActions } from '../../../admin/RowActions';
import { EntityFormModal } from '../../../components/crud/EntityFormModal';
import { useDirectorySearch } from '../use-directory-search';
import { CompactText } from '../../../components/crud/CompactText';
import { EntityTable } from '../../../components/crud/EntityTable';
import { QueryErrorAlert } from '../../../components/crud/QueryErrorAlert';
import { useEntityModal } from '../../../components/crud/use-entity-modal';
import { useDeleteAction } from '../../../components/crud/use-run-action';

interface DepartmentFormValues {
  name: string;
  description?: string;
  branch_id: number;
}

/** Quản lý Khoa / Phòng ban theo chi nhánh (SLIDE4: dept01–dept05). */
export function DepartmentsTab() {
  const [selectedBranch, setSelectedBranch] = useState<number | undefined>();
  const branches = useBranches();
  const branchOptions = (branches.data ?? []).map((b) => ({
    value: toNumericId(b.id),
    label: b.name,
  }));
  const branchFilter = branchOptions.some((o) => o.value === selectedBranch)
    ? selectedBranch
    : undefined;

  const { data, error, isPending } = useDepartments(branchFilter);
  const create = useCreateDepartment();
  const update = useUpdateDepartment();
  const remove = useDeleteDepartment();
  const deleteRow = useDeleteAction('khoa');
  const modal = useEntityModal<DepartmentFormValues, DepartmentListItem>((dept) => ({
    name: dept?.name ?? '',
    description: dept?.description ?? '',
    branch_id: dept ? toNumericId(String(dept.branch_id)) : branchFilter,
  }));
  const branchName = (id: string | number) =>
    branches.data?.find((b) => String(b.id) === String(id))?.name ?? String(id);

  const { filtered, control } = useDirectorySearch(
    data,
    'Tìm theo tên khoa, mô tả hoặc chi nhánh',
    (dept) => `${dept.name} ${dept.description ?? ''} ${branchName(dept.branch_id)}`,
  );

  return (
    <>
      <QueryErrorAlert error={error} />
      <div className="dm-directory-actions">
        {control}
        <Select
          allowClear
          placeholder="Tất cả chi nhánh"
          aria-label="Lọc khoa theo chi nhánh"
          showSearch={{ optionFilterProp: 'label' }}
          options={branchOptions}
          value={branchFilter}
          onChange={(value: number | undefined) => setSelectedBranch(value)}
        />
        <Button type="primary" icon={<PlusOutlined aria-hidden />} onClick={modal.openCreate}>
          Thêm khoa
        </Button>
      </div>
      <EntityTable<DepartmentListItem>
        data={filtered}
        emptyText="Không có khoa phù hợp"
        loading={isPending}
        columns={[
          {
            title: 'Tên khoa',
            dataIndex: 'name',
            className: 'dm-cell-title',
            render: (name: string) => <CompactText value={name} />,
          },
          {
            title: 'Mô tả',
            dataIndex: 'description',
            render: (value: string | null) => <CompactText value={value} />,
          },
          {
            title: 'Chi nhánh',
            dataIndex: 'branch_id',
            render: (id: string | number) => <CompactText value={branchName(id)} />,
          },
          {
            title: 'Thao tác',
            width: 132,
            className: 'dm-cell-wide',
            render: (_, row) => (
              <RowActions
                name={row.name}
                onEdit={() => modal.openEdit(row)}
                onDelete={() => deleteRow(() => remove.mutateAsync(String(row.id)))}
              />
            ),
          },
        ]}
      />
      <EntityFormModal<DepartmentFormValues, DepartmentListItem>
        modal={modal}
        formName="department"
        entityName="khoa"
        saving={create.isPending || update.isPending}
        onCreate={(values) =>
          create.mutateAsync({
            name: values.name.trim(),
            description: values.description?.trim() || undefined,
            branch_id: values.branch_id,
          })
        }
        onUpdate={(dept, values) =>
          update.mutateAsync({
            id: String(dept.id),
            changes: {
              name: values.name.trim(),
              description: values.description?.trim() || null,
              branch_id: values.branch_id,
            },
          })
        }
      >
        <Form.Item
          label="Tên khoa"
          name="name"
          rules={[{ required: true, whitespace: true, message: 'Vui lòng nhập tên khoa' }]}
        >
          <Input maxLength={FIELD_LIMITS.room_name} />
        </Form.Item>
        <Form.Item label="Mô tả" name="description">
          <Input.TextArea rows={2} />
        </Form.Item>
        <Form.Item
          label="Chi nhánh"
          name="branch_id"
          rules={[{ required: true, message: 'Vui lòng chọn chi nhánh' }]}
        >
          <Select showSearch={{ optionFilterProp: 'label' }} options={branchOptions} />
        </Form.Item>
      </EntityFormModal>
    </>
  );
}
