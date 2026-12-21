import { describeError } from '@drmayday/shared';
import { App, Button, Checkbox, Select, Skeleton } from 'antd';
import { useState } from 'react';
import { QueryErrorAlert } from '../../../components/crud/QueryErrorAlert';
import {
  usePermissions,
  useRolePermissions,
  useRoles,
  roleLabel,
  useSaveRolePermissions,
} from '../../../admin/rbac-api';
import { diffPermissions } from './permission-diff';

export function AssignmentTab() {
  const [roleId, setRoleId] = useState<number | undefined>();
  /** Tập quyền đang chọn; undefined = chưa chỉnh, hiển thị đúng quyền đã gán. */
  const [draft, setDraft] = useState<number[] | undefined>();
  const roles = useRoles();
  const permissions = usePermissions();
  const assignment = useRolePermissions(roleId);
  const save = useSaveRolePermissions();
  const { message } = App.useApp();

  const assigned = assignment.data?.map((p) => p.permission_id);
  // Chỉ xét các quyền còn trong danh sách quyền: quyền đã bị xoá ở tab khác (hoặc chưa tải xong
  // danh sách) không được gán lại và cũng không sinh lệnh thu hồi ngoài ý muốn.
  const existing = new Set((permissions.data ?? []).map((p) => p.id));
  const baseline = (assigned ?? []).filter((id) => existing.has(id));
  const selected = draft ? draft.filter((id) => existing.has(id)) : baseline;
  const { toAdd, toRemove } = diffPermissions(baseline, selected);
  const canSave =
    roleId !== undefined &&
    permissions.data !== undefined &&
    assigned !== undefined &&
    toAdd.length + toRemove.length > 0;

  async function handleSave() {
    if (roleId === undefined) return;
    // Không dùng useRunAction vì lưu một phần cần thông báo lỗi riêng (không phải thành công/thất bại).
    try {
      const { failedAdd, failedRemove, firstError } = await save.mutateAsync({
        roleId,
        toAdd,
        toRemove,
      });
      if (failedAdd + failedRemove === 0) {
        void message.success('Đã lưu phân quyền');
      } else {
        const parts = [
          failedAdd > 0 && `không gán được ${failedAdd} quyền`,
          failedRemove > 0 && `không thu hồi được ${failedRemove} quyền`,
        ].filter(Boolean);
        void message.error(`Lưu một phần: ${parts.join(' / ')}. ${describeError(firstError)}`);
      }
    } catch (err) {
      void message.error(describeError(err));
      return;
    }
    // Danh sách đã được làm mới: hiển thị lại đúng trạng thái thực tế trên máy chủ.
    setDraft(undefined);
  }

  return (
    <>
      <QueryErrorAlert error={roles.error ?? permissions.error ?? assignment.error} />
      <div className="dm-directory-actions">
        <Select
          placeholder="Chọn vai trò"
          aria-label="Chọn vai trò"
          showSearch={{ optionFilterProp: 'label' }}
          disabled={save.isPending}
          loading={roles.isPending}
          options={(roles.data ?? []).map((role) => ({ value: role.id, label: roleLabel(role) }))}
          value={roleId}
          onChange={(value: number) => {
            setRoleId(value);
            setDraft(undefined);
          }}
        />
        {roleId !== undefined && assigned && permissions.data && (
          <span className="dm-directory-count" aria-live="polite">
            Đã chọn {selected.length}/{permissions.data.length} quyền
            {canSave && ` · Thêm ${toAdd.length}, thu hồi ${toRemove.length}`}
          </span>
        )}
        <Button type="primary" disabled={!canSave} loading={save.isPending} onClick={handleSave}>
          Lưu phân quyền
        </Button>
      </div>
      {roleId === undefined && (
        <p className="dm-directory-note">
          Chọn vai trò để xem và chỉnh sửa các quyền đang được gán.
        </p>
      )}
      {roleId !== undefined && (
        <>
          {(permissions.isPending || assignment.isPending) && (
            <Skeleton active paragraph={{ rows: 2 }} />
          )}
          {!permissions.isPending && !assignment.isPending && (
            <Checkbox.Group<number>
              className="dm-permission-list"
              disabled={assigned === undefined || save.isPending}
              value={selected}
              onChange={setDraft}
            >
              {permissions.data?.map((permission) => (
                <Checkbox
                  key={permission.id}
                  value={permission.id}
                  aria-label={permission.name}
                  aria-describedby={
                    permission.description ? `permission-${permission.id}` : undefined
                  }
                >
                  {permission.description && (
                    <span className="dm-permission-description" id={`permission-${permission.id}`}>
                      {permission.description}
                    </span>
                  )}
                  <span className="dm-permission-name">{permission.name}</span>
                </Checkbox>
              ))}
            </Checkbox.Group>
          )}
          {permissions.data?.length === 0 && (
            <p className="dm-directory-note">Chưa có quyền hạn.</p>
          )}
        </>
      )}
    </>
  );
}
