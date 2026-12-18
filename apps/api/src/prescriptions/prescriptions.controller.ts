import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { PrescriptionData } from '@drmayday/shared';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { VerifiedJwt } from '../auth/jwt-payload.js';
import { ResponseCode } from '../common/response-code.decorator.js';
import { RequirePermission } from '../permissions/require-permission.decorator.js';
import { RequireRole } from '../roles/require-role.decorator.js';
import { PrescriptionsService } from './prescriptions.service.js';

/** SLIDE7: rx01 (POST /prescriptions) + bổ sung GET /prescriptions/record/:record_id cho Web/Mobile. */
@ApiTags('prescriptions')
@ApiBearerAuth()
@Controller('prescriptions')
export class PrescriptionsController {
  constructor(private readonly prescriptions: PrescriptionsService) {}

  @Post()
  @RequireRole('bac_si')
  @RequirePermission('examine_medical_records')
  @ResponseCode('1001')
  create(@CurrentUser() user: VerifiedJwt, @Body() body: unknown): Promise<PrescriptionData> {
    return this.prescriptions.create(Number(user.sub), Number(user.role_id), body);
  }

  @Get('record/:record_id')
  getByRecord(
    @CurrentUser() user: VerifiedJwt,
    @Param('record_id') recordId: string,
  ): Promise<PrescriptionData | null> {
    return this.prescriptions.getByRecordId(Number(user.sub), Number(user.role_id), recordId);
  }
}
