import { LIMIT_DEFAULT, PAGE_DEFAULT, type AdminUserListItem } from '@drmayday/shared';
import { Button, Select } from 'antd';
import { useState } from 'react';
import { PlusOutlined, UserAddOutlined } from '@ant-design/icons';
import { useDirectorySearch } from './use-directory-search';
import { CompactText } from '../../components/crud/CompactText';
import { EntityTable } from '../../components/crud/EntityTable';
import { QueryErrorAlert } from '../../components/crud/QueryErrorAlert';
import { usePageClamp } from '../../components/crud/use-page-clamp';
import { RowActions } from '../../admin/RowActions';
import { roleLabel, useRoles } from '../../admin/rbac-api';
import { useDeleteAction } from '../../components/crud/use-run-action';
import { isPatientRole, useAdminUsers, useDeleteUser } from '../../admin/users-api';
import { useAuth } from '../../auth/useAuth';
import { Page } from '../../layout/Page';
import { Panel, PanelToolbar } from '../../layout/Panel';
import { StatusBadge } from '../../theme/StatusBadge';
import { AssignUserModal } from './users/AssignUserModal';
import { CreateStaffModal } from './users/CreateStaffModal';
import { UserDetailDrawer } from './users/UserDetailDrawer';
import { UserExtraActions } from './users/UserExtraActions';
import { UserFormModal } from './users/UserFormModal';
import { useAssignUserModal, useCreateStaffModal, useUserFormModal } from './users/user-modals';

export function UsersPage() {
  const [page, setPage] = useState(PAGE_DEFAULT);
  const [limit, setLimit] = useState(LIMIT_DEFAULT);
  const [roleFilter, setRoleFilter] = useState<number | undefined>();
  const [viewingId, setViewingId] = useState<number | undefined>();

  const roles = useRoles();
  const roleList = roles.data ?? [];
  const { data, error, isPending, isPlaceholderData } = useAdminUsers({
    page,
    limit,
    role_id: roleFilter,
  });
  const remove = useDeleteUser();
  const deleteRow = useDeleteAction('người dùng');
  const userModal = useUserFormModal();
  const staffModal = useCreateStaffModal();
  const assignModal = useAssignUserModal();
  // user_id đăng nhập là string, của danh sách là số: đổi sang số một lần để so sánh.
  const { user } = useAuth();
  const currentUserId = user ? Number(user.user_id) : undefined;

  usePageClamp({ data, isPlaceholderData, page, limit, setPage });

  const search = useDirectorySearch(
    data?.items,
    'Lọc trang này theo tên, số điện thoại',
    (row) => `${row.full_name} ${row.phone}`,
  );
  const roleOf = (id: number) => roleList.find((r) => r.id === id);
  const roleName = (id: number) => {
    const role = roleOf(id);
    return role ? roleLabel(role) : roles.isPending ? '…' : id;
  };

  return (
    <Page
      title="Người dùng"
      subtitle={data && !isPlaceholderData ? `${data.total} tài khoản` : undefined}
      actions={
        <>
          <Button type="primary" icon={<PlusOutlined aria-hidden />} onClick={userModal.openCreate}>
            Thêm người dùng
          </Button>
          <Button icon={<UserAddOutlined aria-hidden />} onClick={staffModal.openCreate}>
            Thêm nhân viên
          </Button>
        </>
      }
    >
      <QueryErrorAlert error={error ?? roles.error} />
      <Panel flush className="dm-user-list">
        <PanelToolbar>
          {search.control}
          <Select
            allowClear
            placeholder="Tất cả vai trò"
            aria-label="Lọc theo vai trò"
            className="dm-user-list__role"
            showSearch={{ optionFilterProp: 'label' }}
            options={roleList.map((r) => ({ value: r.id, label: roleLabel(r) }))}
            value={roleFilter}
            onChange={(value: number | undefined) => {
              search.clear();
              setRoleFilter(value);
              setPage(PAGE_DEFAULT);
            }}
          />
        </PanelToolbar>
        <EntityTable<AdminUserListItem>
          rowKey="user_id"
          data={search.filtered}
          emptyText="Không có người dùng phù hợp trên trang này"
          className="dm-table-wide"
          loading={isPending || isPlaceholderData}
          pagination={{
            current: page,
            pageSize: limit,
            total: data?.total ?? 0,
            showSizeChanger: true,
            ...(search.active
              ? { showTotal: () => `${search.filtered?.length ?? 0} kết quả trên trang này` }
              : {}),
            onChange: (nextPage, nextLimit) => {
              search.clear();
              setPage(nextPage);
              setLimit(nextLimit);
            },
          }}
          columns={[
            {
              title: 'Họ và tên',
              dataIndex: 'full_name',
              className: 'dm-cell-title',
              render: (name: string) => <CompactText value={name} />,
            },
            { title: 'Số điện thoại', dataIndex: 'phone', className: 'num', width: 148 },
            {
              title: 'Vai trò',
              dataIndex: 'role_id',
              // Trong lúc tải vai trò, không lộ id số.
              render: (id: number) => <CompactText value={String(roleName(id))} />,
            },
            {
              title: 'Trạng thái',
              width: 135,
              dataIndex: 'is_active',
              render: (active: number) =>
                active === 1 ? (
                  <StatusBadge tone="green">Hoạt động</StatusBadge>
                ) : (
                  <StatusBadge tone="neutral">Đã khoá</StatusBadge>
                ),
            },
            {
              title: 'Thao tác',
              className: 'dm-cell-wide',
              width: 285,
              render: (_, row) => {
                const role = roleOf(row.role_id);
                return (
                  <RowActions
                    name={row.full_name}
                    extra={
                      <UserExtraActions
                        user={row}
                        patient={role !== undefined && isPatientRole(role)}
                        canAssign={role !== undefined && !isPatientRole(role)}
                        onView={(u) => setViewingId(u.user_id)}
                        onAssign={assignModal.openEdit}
                      />
                    }
                    onEdit={() => userModal.openEdit(row)}
                    deleteDisabled={row.user_id === currentUserId}
                    onDelete={() => deleteRow(() => remove.mutateAsync(row.user_id))}
                  />
                );
              },
            },
          ]}
        />
      </Panel>
      <UserFormModal modal={userModal} roles={roleList} />
      <CreateStaffModal modal={staffModal} roles={roleList} />
      <AssignUserModal modal={assignModal} />
      <UserDetailDrawer
        userId={viewingId}
        roles={roleList}
        onClose={() => setViewingId(undefined)}
      />
    </Page>
  );
}
