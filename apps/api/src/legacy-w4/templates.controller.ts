import { Body, Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Paginated } from '../common/paginated.js';
import { ResponseCode } from '../common/response-code.decorator.js';
import { RequirePermission } from '../permissions/require-permission.decorator.js';
import { RequireRole } from '../roles/require-role.decorator.js';
import type {
  SectionSummaryRecord,
  TemplateDetailRecord,
  TemplateQuestionRecord,
  TemplateSummaryRecord,
} from './legacy-w4.repository.js';
import { LegacyW4Service } from './legacy-w4.service.js';

/** SLIDE11: tmpl01–tmpl05, sec01–sec03, ques01–ques03 trên đường dẫn chuẩn /api/v1/templates. */
@ApiTags('templates')
@ApiBearerAuth()
@Controller('templates')
export class TemplatesController {
  constructor(private readonly w4: LegacyW4Service) {}

  @Post()
  @RequireRole('admin')
  @RequirePermission('manage_facilities')
  @ResponseCode('1001')
  createTemplate(@Body() body: unknown): Promise<TemplateSummaryRecord> {
    return this.w4.createTemplate(body);
  }

  @Get('all')
  listTemplates(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ): Promise<Paginated<TemplateSummaryRecord>> {
    return this.w4.listTemplates(page, limit);
  }

  @Post('sections/:id/questions')
  @RequireRole('admin')
  @RequirePermission('manage_facilities')
  @ResponseCode('1001')
  createQuestion(
    @Param('id') sectionId: string,
    @Body() body: unknown,
  ): Promise<TemplateQuestionRecord> {
    return this.w4.createQuestion(sectionId, body);
  }

  @Put('sections/:id')
  @RequireRole('admin')
  @RequirePermission('manage_facilities')
  updateSection(@Param('id') id: string, @Body() body: unknown): Promise<SectionSummaryRecord> {
    return this.w4.updateSection(id, body);
  }

  @Delete('sections/:id')
  @RequireRole('admin')
  @RequirePermission('manage_facilities')
  async deleteSection(@Param('id') id: string): Promise<Record<string, never>> {
    await this.w4.deleteSection(id);
    return {};
  }

  @Put('questions/:id')
  @RequireRole('admin')
  @RequirePermission('manage_facilities')
  updateQuestion(@Param('id') id: string, @Body() body: unknown): Promise<TemplateQuestionRecord> {
    return this.w4.updateQuestion(id, body);
  }

  @Delete('questions/:id')
  @RequireRole('admin')
  @RequirePermission('manage_facilities')
  async deleteQuestion(@Param('id') id: string): Promise<Record<string, never>> {
    await this.w4.deleteQuestion(id);
    return {};
  }

  @Post(':code/sections')
  @RequireRole('admin')
  @RequirePermission('manage_facilities')
  @ResponseCode('1001')
  createSection(
    @Param('code') code: string,
    @Body() body: unknown,
  ): Promise<SectionSummaryRecord> {
    return this.w4.createSection(code, body);
  }

  @Get(':code')
  getTemplate(@Param('code') code: string): Promise<TemplateDetailRecord> {
    return this.w4.getTemplate(code);
  }

  @Put(':code')
  @RequireRole('admin')
  @RequirePermission('manage_facilities')
  updateTemplate(@Param('code') code: string, @Body() body: unknown): Promise<TemplateSummaryRecord> {
    return this.w4.updateTemplate(code, body);
  }

  @Delete(':code')
  @RequireRole('admin')
  @RequirePermission('manage_facilities')
  async deleteTemplate(@Param('code') code: string): Promise<Record<string, never>> {
    await this.w4.deleteTemplate(code);
    return {};
  }
}
