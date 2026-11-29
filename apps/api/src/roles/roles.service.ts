import { Injectable } from '@nestjs/common';
import type { RoleData } from '@drmayday/shared';
import { AppException, conflict, notFound } from '../common/app.exception.js';
import { PermissionCache } from '../permissions/permission-cache.js';
import type { CreateRoleDto } from './dto/create-role.dto.js';
import { toRoleData } from './role-mapping.js';
import { RolesRepository } from './roles.repository.js';

const RESERVED_ROLE_NAMES = new Set([
  'admin',
  'doctor',
  'patient',
  'nurse',
  'technician',
  'bac_si',
  'benh_nhan',
  'dieu_duong',
  'ky_thuat_vien',
]);

const LEGACY_ROLE_ALIAS: Record<string, string> = {
  bac_si: 'doctor',
  benh_nhan: 'patient',
  dieu_duong: 'nurse',
  ky_thuat_vien: 'technician',
};

/** Sheet role01–02 (spec A, mục 5.4). */
@Injectable()
export class RolesService {
  constructor(
    private readonly roles: RolesRepository,
    private readonly cache: PermissionCache,
  ) {}

  /** display_name vắng thì lấy bằng name (MT-105); trùng tên → 2003 (409, RolesRepository). */
  async create(dto: CreateRoleDto, isLegacy = false): Promise<RoleData> {
    let parentRoleId: number | null = null;
    if (dto.parent_role_id !== undefined && dto.parent_role_id !== null) {
      if (typeof dto.parent_role_id !== 'number' || !Number.isInteger(dto.parent_role_id)) {
        throw new AppException('2002', { field: 'parent_role_id' });
      }
      if (dto.parent_role_id < 1 || dto.parent_role_id > Number.MAX_SAFE_INTEGER) {
        throw new AppException('2003', { field: 'parent_role_id' });
      }
      const parent = await this.roles.findById(dto.parent_role_id);
      if (!parent) throw notFound();
      parentRoleId = dto.parent_role_id;
    }
    if (isLegacy && RESERVED_ROLE_NAMES.has(dto.name)) throw conflict();
    const role = await this.roles.create({
      name: dto.name,
      displayName: dto.display_name ?? dto.name,
      description: dto.description ?? null,
    });
    if (parentRoleId !== null) {
      await this.roles.setParentRoleId(role.id, parentRoleId);
    }
    this.cache.invalidate();
    const data = toRoleData(role);
    return isLegacy ? ({ ...data, parent_role_id: parentRoleId } as RoleData) : data;
  }

  async list(isLegacy = false): Promise<RoleData[]> {
    const items = await this.roles.list();
    if (!isLegacy) return items.map(toRoleData);
    const parents = await this.roles.getParentRoleIds();
    return items.map((role) => {
      const data = toRoleData(role);
      return {
        ...data,
        name: LEGACY_ROLE_ALIAS[data.name] ?? data.name,
        parent_role_id: parents.get(role.id) ?? null,
      } as RoleData;
    });
  }
}
