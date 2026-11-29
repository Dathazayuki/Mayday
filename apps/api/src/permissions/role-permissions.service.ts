import { Injectable } from '@nestjs/common';
import type { RolePermissionData } from '@drmayday/shared';
import { AppException, invalidReference, notFound } from '../common/app.exception.js';
import { ADMIN_ROLE_NAME } from '../roles/role-names.js';
import { RolesRepository } from '../roles/roles.repository.js';
import type { SetRolePermissionsDto } from './dto/set-role-permissions.dto.js';
import { PermissionCache } from './permission-cache.js';
import { toRolePermissionData } from './permission-mapping.js';
import { PermissionsRepository } from './permissions.repository.js';

/** Sheet roleperm01–03 (spec giai đoạn 2, mục 3.4). Mọi thao tác ghi đều xoá cache của PermissionsGuard. */
@Injectable()
export class RolePermissionsService {
  constructor(
    private readonly roles: RolesRepository,
    private readonly permissions: PermissionsRepository,
    private readonly cache: PermissionCache,
  ) {}

  /**
   * Vai trò hoặc một quyền nào đó không tồn tại → 2003. Quyền đã gán thì bỏ qua (test case slide 38).
   * `assignedBy`: người gọi, ghi vào `ma_nguoi_gan` (D15).
   */
  async assign(dto: SetRolePermissionsDto, assignedBy: number, isLegacy = false): Promise<void> {
    if (!(await this.roles.findById(dto.role_id))) {
      throw isLegacy ? notFound() : invalidReference('role_id');
    }
    const permissionIds = [...new Set(dto.permissions)];
    if ((await this.permissions.countExisting(permissionIds)) !== permissionIds.length) {
      throw isLegacy ? notFound() : invalidReference('permissions');
    }
    await this.permissions.grant(dto.role_id, permissionIds, assignedBy);
    this.cache.invalidate();
  }

  /** Vai trò không tồn tại → 2003 (404). */
  async listByRole(roleId: number): Promise<RolePermissionData[]> {
    if (!(await this.roles.findById(roleId))) throw notFound();
    return (await this.permissions.findGranted(roleId)).map(toRolePermissionData);
  }

  /** Vai trò chưa được gán quyền này → 2003 (404). Quyền của admin được bảo vệ (3101). */
  async revoke(roleId: number, permissionId: number, isLegacy = false): Promise<void> {
    if (isLegacy) {
      const role = await this.roles.findById(roleId);
      if (role?.name === ADMIN_ROLE_NAME) throw new AppException('3101');
    }
    if (!(await this.permissions.revoke(roleId, permissionId))) throw notFound();
    this.cache.invalidate();
  }
}
