import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { LabRequestData, LabResultRequestData } from '@drmayday/shared';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { VerifiedJwt } from '../auth/jwt-payload.js';
import { ResponseCode } from '../common/response-code.decorator.js';
import { RequirePermission } from '../permissions/require-permission.decorator.js';
import { RequireRole } from '../roles/require-role.decorator.js';
import { LabsService } from './labs.service.js';

/** SLIDE7: lab01 (POST /lab-requests), lab02 (GET /lab-results/:record_id) + nhập kết quả. */
@ApiTags('labs')
@ApiBearerAuth()
@Controller()
export class LabsController {
  constructor(private readonly labs: LabsService) {}

  @Post('lab-requests')
  @RequireRole('bac_si')
  @RequirePermission('examine_medical_records')
  @ResponseCode('1001')
  createRequest(@CurrentUser() user: VerifiedJwt, @Body() body: unknown): Promise<LabRequestData> {
    return this.labs.createRequest(Number(user.sub), Number(user.role_id), body);
  }

  @Get('lab-results/:record_id')
  getResults(
    @CurrentUser() user: VerifiedJwt,
    @Param('record_id') recordId: string,
  ): Promise<LabResultRequestData[]> {
    return this.labs.getResults(Number(user.sub), Number(user.role_id), recordId);
  }

  @Post('lab-results/:item_id')
  submitResult(
    @CurrentUser() user: VerifiedJwt,
    @Param('item_id') itemId: string,
    @Body() body: unknown,
  ): Promise<{ saved: true }> {
    return this.labs.submitResult(Number(user.sub), Number(user.role_id), itemId, body);
  }
}
