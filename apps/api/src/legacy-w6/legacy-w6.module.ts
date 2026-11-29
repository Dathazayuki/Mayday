import { Module } from '@nestjs/common';
import { RolesModule } from '../roles/roles.module.js';
import { LegacyW6Controller } from './legacy-w6.controller.js';
import { LegacyW6Repository } from './legacy-w6.repository.js';
import { LegacyW6Service } from './legacy-w6.service.js';

@Module({
  imports: [RolesModule],
  controllers: [LegacyW6Controller],
  providers: [LegacyW6Repository, LegacyW6Service],
  exports: [LegacyW6Repository],
})
export class LegacyW6Module {}
