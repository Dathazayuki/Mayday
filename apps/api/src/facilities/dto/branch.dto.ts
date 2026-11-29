import type { CreateBranchRequest, UpdateBranchRequest } from '@drmayday/shared';
import { IsDefined, IsString, Matches, ValidateIf } from 'class-validator';
import { isPresent } from '../../common/is-present.js';
import { NonBlankTextRule } from './field-rules.js';

/** chinhanh.dia_chi là TEXT: giữ giới hạn API. */
const ADDRESS_MAX_LENGTH = 255;
const BRANCH_NAME_MAX = 100;
const BRANCH_PHONE_PATTERN = /^0(?:[35789]\d{8}|2\d{8,9})$/;

/** POST /branches: cả ba trường bắt buộc. */
export class CreateBranchDto implements CreateBranchRequest {
  @IsDefined()
  @NonBlankTextRule(BRANCH_NAME_MAX)
  @Matches(/^[^<>]*$/)
  name: string;

  @IsDefined()
  @NonBlankTextRule(ADDRESS_MAX_LENGTH)
  @Matches(/^[^<>]*$/)
  address: string;

  @IsDefined()
  @IsString()
  @Matches(BRANCH_PHONE_PATTERN)
  phone: string;
}

/** PUT /branches/:id: ít nhất một trường (BranchesService kiểm tra, 2001). */
export class UpdateBranchDto implements UpdateBranchRequest {
  @ValidateIf(isPresent)
  @NonBlankTextRule(BRANCH_NAME_MAX)
  @Matches(/^[^<>]*$/)
  name?: string;

  @ValidateIf(isPresent)
  @NonBlankTextRule(ADDRESS_MAX_LENGTH)
  @Matches(/^[^<>]*$/)
  address?: string;

  @ValidateIf(isPresent)
  @IsString()
  @Matches(BRANCH_PHONE_PATTERN)
  phone?: string;
}
