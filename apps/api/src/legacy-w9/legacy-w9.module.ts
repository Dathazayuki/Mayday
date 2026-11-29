import { Module } from '@nestjs/common';
import { RolesModule } from '../roles/roles.module.js';
import { LegacyW9Controller } from './legacy-w9.controller.js';
import { LegacyW9Repository } from './legacy-w9.repository.js';
import { LegacyW9Service } from './legacy-w9.service.js';

@Module({
  imports: [RolesModule],
  controllers: [LegacyW9Controller],
  providers: [LegacyW9Repository, LegacyW9Service],
  exports: [LegacyW9Repository],
})
export class LegacyW9Module {}
