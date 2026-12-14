import { Module } from '@nestjs/common';
import { DepartmentsController } from './departments.controller.js';
import { LegacyW4Controller } from './legacy-w4.controller.js';
import { LegacyW4Repository } from './legacy-w4.repository.js';
import { LegacyW4Service } from './legacy-w4.service.js';
import { TemplatesController } from './templates.controller.js';

/** Module tương thích Tuần 4–5 và đường dẫn chuẩn /api/v1/departments, /api/v1/templates. */
@Module({
  controllers: [LegacyW4Controller, DepartmentsController, TemplatesController],
  providers: [LegacyW4Service, LegacyW4Repository],
})
export class LegacyW4Module {}
