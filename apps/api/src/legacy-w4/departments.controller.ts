import { Body, Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ResponseCode } from '../common/response-code.decorator.js';
import { RequirePermission } from '../permissions/require-permission.decorator.js';
import { RequireRole } from '../roles/require-role.decorator.js';
import type { DepartmentRecord } from './legacy-w4.repository.js';
import { LegacyW4Service } from './legacy-w4.service.js';

/** SLIDE4: dept01–dept05 trên đường dẫn chuẩn /api/v1/departments. */
@ApiTags('departments')
@ApiBearerAuth()
@Controller('departments')
export class DepartmentsController {
  constructor(private readonly w4: LegacyW4Service) {}

  @Post()
  @RequireRole('admin')
  @RequirePermission('manage_facilities')
  @ResponseCode('1001')
  create(@Body() body: unknown): Promise<DepartmentRecord> {
    return this.w4.createDepartment(body);
  }

  @Get()
  list(@Query('branch_id') branchId?: string): Promise<DepartmentRecord[]> {
    return this.w4.listDepartments(branchId);
  }

  @Get(':id')
  detail(@Param('id') id: string): Promise<DepartmentRecord> {
    return this.w4.getDepartment(id);
  }

  @Put(':id')
  @RequireRole('admin')
  @RequirePermission('manage_facilities')
  update(@Param('id') id: string, @Body() body: unknown): Promise<DepartmentRecord> {
    return this.w4.updateDepartment(id, body);
  }

  @Delete(':id')
  @RequireRole('admin')
  @RequirePermission('manage_facilities')
  async remove(@Param('id') id: string): Promise<Record<string, never>> {
    await this.w4.deleteDepartment(id);
    return {};
  }
}
