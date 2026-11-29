import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { VerifiedJwt } from '../auth/jwt-payload.js';
import type { Paginated } from '../common/paginated.js';
import {
  type W6Answer,
  type W6MedicalRecord,
  type W6ScreeningQuestion,
} from './legacy-w6.repository.js';
import { LegacyW6Service } from './legacy-w6.service.js';

@ApiTags('legacy-w6')
@ApiBearerAuth()
@Controller('legacy-w6/medical_records')
export class LegacyW6Controller {
  constructor(private readonly w6: LegacyW6Service) {}

  @Get('classify-questions')
  classifyQuestions(): Promise<W6ScreeningQuestion[]> {
    return this.w6.getClassifyQuestions();
  }

  @Post('classify')
  classify(@Body() body: unknown): Promise<{ template_id: string; template_name: string }> {
    return this.w6.classify(body);
  }

  @Post()
  create(@CurrentUser() user: VerifiedJwt, @Body() body: unknown): Promise<W6MedicalRecord> {
    return this.w6.createRecord(Number(user.sub), Number(user.role_id), body);
  }

  @Get('all')
  list(
    @CurrentUser() user: VerifiedJwt,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('status') status?: string,
    @Query('patient_id') patient_id?: string,
  ): Promise<Paginated<W6MedicalRecord>> {
    return this.w6.listRecords(Number(user.sub), Number(user.role_id), {
      page,
      limit,
      status,
      patient_id,
    });
  }

  @Get('patients/:patientId')
  patientHistory(
    @CurrentUser() user: VerifiedJwt,
    @Param('patientId') patientId: string,
  ): Promise<W6MedicalRecord[]> {
    return this.w6.getPatientHistory(Number(user.sub), Number(user.role_id), patientId);
  }

  @Get(':id/summary')
  summary(
    @CurrentUser() user: VerifiedJwt,
    @Param('id') id: string,
  ): Promise<{ medical_record_id: number; status: string; patient_name: string; created_at: string }> {
    return this.w6.getSummary(Number(user.sub), Number(user.role_id), id);
  }

  @Post(':id/accept')
  accept(@CurrentUser() user: VerifiedJwt, @Param('id') id: string): Promise<W6MedicalRecord> {
    return this.w6.acceptRecord(Number(user.sub), Number(user.role_id), id);
  }

  @Get(':id/answers')
  getAnswers(@CurrentUser() user: VerifiedJwt, @Param('id') id: string): Promise<W6Answer[]> {
    return this.w6.getAnswers(Number(user.sub), Number(user.role_id), id);
  }

  @Put(':id/answers')
  saveAnswers(
    @CurrentUser() user: VerifiedJwt,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<{ count: number }> {
    return this.w6.saveAnswers(Number(user.sub), Number(user.role_id), id, body);
  }

  @Patch(':id/status')
  updateStatus(
    @CurrentUser() user: VerifiedJwt,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<W6MedicalRecord> {
    return this.w6.updateStatus(Number(user.sub), Number(user.role_id), id, body);
  }

  @Get(':id')
  get(@CurrentUser() user: VerifiedJwt, @Param('id') id: string): Promise<W6MedicalRecord> {
    return this.w6.getRecord(Number(user.sub), Number(user.role_id), id);
  }

  @Put(':id')
  update(
    @CurrentUser() user: VerifiedJwt,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<W6MedicalRecord> {
    return this.w6.updateRecord(Number(user.sub), Number(user.role_id), id, body);
  }

  @Delete(':id')
  async remove(
    @CurrentUser() user: VerifiedJwt,
    @Param('id') id: string,
  ): Promise<Record<string, never>> {
    await this.w6.deleteRecord(Number(user.sub), Number(user.role_id), id);
    return {};
  }
}
