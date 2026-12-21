import { FIELD_LIMITS, isValidVietnamPhone, type BranchListItem } from '@drmayday/shared';
import { Button, Form, Input } from 'antd';
import { EntityFormModal } from '../../../components/crud/EntityFormModal';
import { PlusOutlined } from '@ant-design/icons';
import { useDirectorySearch } from '../use-directory-search';
import { CompactText } from '../../../components/crud/CompactText';
import { EntityTable } from '../../../components/crud/EntityTable';
import {
  useBranches,
  useCreateBranch,
  useDeleteBranch,
  useUpdateBranch,
} from '../../../admin/facilities-api';
import { QueryErrorAlert } from '../../../components/crud/QueryErrorAlert';
import { RowActions } from '../../../admin/RowActions';
import { useEntityModal } from '../../../components/crud/use-entity-modal';
import { useDeleteAction } from '../../../components/crud/use-run-action';

interface BranchFormValues {
  name: string;
  address: string;
  phone: string;
}

function toBody(values: BranchFormValues) {
  return {
    name: values.name.trim(),
    address: values.address.trim(),
    phone: values.phone.trim(),
  };
}

export function BranchesTab() {
  const { data, error, isPending } = useBranches();
  const create = useCreateBranch();
  const update = useUpdateBranch();
  const remove = useDeleteBranch();
  const deleteRow = useDeleteAction('chi nhánh');
  const modal = useEntityModal<BranchFormValues, BranchListItem>((branch) => ({
    name: branch?.name ?? '',
    address: branch?.address ?? '',
    phone: branch?.phone ?? '',
  }));

  const { filtered, control } = useDirectorySearch(
    data,
    'Tìm chi nhánh, địa chỉ hoặc số điện thoại',
    (branch) => `${branch.name} ${branch.address ?? ''} ${branch.phone ?? ''}`,
  );

  return (
    <>
      <QueryErrorAlert error={error} />
      <div className="dm-directory-actions">
        {control}
        <span className="dm-directory-count">{filtered?.length ?? 0} chi nhánh</span>
        <Button type="primary" icon={<PlusOutlined aria-hidden />} onClick={modal.openCreate}>
          Thêm chi nhánh
        </Button>
      </div>
      <EntityTable<BranchListItem>
        data={filtered}
        emptyText="Không có chi nhánh phù hợp"
        loading={isPending}
        columns={[
          {
            title: 'Tên',
            dataIndex: 'name',
            className: 'dm-cell-title',
            width: '25%',
            render: (name: string) => <CompactText value={name} />,
          },
          {
            title: 'Địa chỉ',
            dataIndex: 'address',
            render: (address: string) => <CompactText value={address} />,
          },
          { title: 'Số điện thoại', dataIndex: 'phone', width: 140, className: 'num' },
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
      <EntityFormModal<BranchFormValues, BranchListItem>
        modal={modal}
        formName="branch"
        entityName="chi nhánh"
        saving={create.isPending || update.isPending}
        onCreate={(values) => create.mutateAsync(toBody(values))}
        onUpdate={(branch, values) =>
          update.mutateAsync({ id: branch.id, changes: toBody(values) })
        }
      >
        <Form.Item
          label="Tên chi nhánh"
          name="name"
          rules={[{ required: true, whitespace: true, message: 'Vui lòng nhập tên chi nhánh' }]}
        >
          <Input maxLength={FIELD_LIMITS.branch_name} />
        </Form.Item>
        <Form.Item
          label="Địa chỉ"
          name="address"
          rules={[{ required: true, whitespace: true, message: 'Vui lòng nhập địa chỉ' }]}
        >
          <Input />
        </Form.Item>
        <Form.Item
          label="Số điện thoại"
          name="phone"
          rules={[
            { required: true, whitespace: true, message: 'Vui lòng nhập số điện thoại' },
            {
              validator: (_, value: string | undefined) =>
                !value?.trim() || isValidVietnamPhone(value.trim())
                  ? Promise.resolve()
                  : Promise.reject(
                      new Error('Số điện thoại không đúng định dạng (VD: 0912345678)'),
                    ),
            },
          ]}
        >
          <Input />
        </Form.Item>
      </EntityFormModal>
    </>
  );
}
