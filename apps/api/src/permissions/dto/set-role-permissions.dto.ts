import type { SetRolePermissionsRequest } from '@drmayday/shared';
import { ArrayMaxSize, ArrayNotEmpty, IsArray, IsDefined } from 'class-validator';
import { IdRule } from '../../common/id.js';

/**
 * POST /role_permissions — Sheet roleperm01. Mảng rỗng → 2001 (legacy 1004), phần tử không phải số nguyên → 2002,
 * vượt MAX_ID hoặc quá 100 phần tử → 2003 (luật id chung, common/id.ts).
 */
export class SetRolePermissionsDto implements SetRolePermissionsRequest {
  @IsDefined()
  @IdRule()
  role_id: number;

  @IsDefined()
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(100)
  @IdRule({ each: true })
  permissions: number[];
}
