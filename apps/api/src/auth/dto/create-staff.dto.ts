import { IntersectionType } from '@nestjs/swagger';
import type { CreateStaffRequest } from '@drmayday/shared';
import { IsDefined, IsOptional, Min } from 'class-validator';
import { IdRule } from '../../common/id.js';
import { PlacementDto } from '../../facilities/dto/placement.dto.js';
import { SignupDto } from './signup.dto.js';

export class CreateStaffDto
  extends IntersectionType(SignupDto, PlacementDto)
  implements CreateStaffRequest
{
  @IsDefined()
  @IdRule()
  @Min(1)
  role_id: number;

  @IsOptional()
  department_id?: unknown;

  @IsOptional()
  room_id?: unknown;
}
