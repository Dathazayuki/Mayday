import type { Aas7EligibilityData, Aas7ScoreData, Aas7WeekData } from '@drmayday/shared';
import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { VerifiedJwt } from '../auth/jwt-payload.js';
import { Aas7Service } from './aas7.service.js';

@Controller('aas7-scores')
export class Aas7Controller {
  constructor(private readonly aas7: Aas7Service) {}

  @Get('eligibility')
  checkEligibility(
    @CurrentUser() user: VerifiedJwt,
    @Query('patient_id') patientId?: string,
  ): Promise<Aas7EligibilityData> {
    return this.aas7.checkEligibility(Number(user.sub), Number(user.role_id), patientId);
  }

  @Post()
  createAas7(@CurrentUser() user: VerifiedJwt, @Body() body: unknown): Promise<Aas7ScoreData> {
    return this.aas7.createAas7(Number(user.sub), Number(user.role_id), body);
  }

  @Get('patient/:patientId')
  listAas7ByPatient(
    @CurrentUser() user: VerifiedJwt,
    @Param('patientId') patientId: string,
  ): Promise<Aas7ScoreData[]> {
    return this.aas7.listAas7ByPatient(Number(user.sub), Number(user.role_id), patientId);
  }

  @Get('week/:patientId')
  getAas7Week(
    @CurrentUser() user: VerifiedJwt,
    @Param('patientId') patientId: string,
    @Query('start_date') startDate?: string,
  ): Promise<Aas7WeekData> {
    return this.aas7.getAas7Week(Number(user.sub), Number(user.role_id), patientId, startDate);
  }
}
