import {
  GENDER_VALUES,
  PASSWORD_MIN_LENGTH,
  type Gender,
  type SignupRequest,
} from '@drmayday/shared';
import {
  IsDefined,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { IsVietnamPhone } from '../../common/is-vietnam-phone.decorator.js';

/** POST /auth/signup — Sheet tab "1.1 signup". */
export class SignupDto implements SignupRequest {
  @IsDefined()
  @IsString()
  @MaxLength(100) // tối đa 100 ký tự (workbook W1-SGN-24)
  @Matches(/^[^<>]*$/) // không HTML/script
  @Matches(/\S/) // chỉ có khoảng trắng → 2003
  full_name: string;

  @IsDefined()
  @IsString()
  @IsVietnamPhone()
  phone: string;

  @IsDefined()
  @IsString()
  @MinLength(PASSWORD_MIN_LENGTH)
  @MaxLength(64)
  @Matches(/\S/) // không chỉ khoảng trắng
  password: string;

  @IsOptional()
  @IsString()
  @IsIn(GENDER_VALUES)
  gender?: Gender;
}

