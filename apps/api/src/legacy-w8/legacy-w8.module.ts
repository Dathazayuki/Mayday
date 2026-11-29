import { Module } from '@nestjs/common';
import { RolesModule } from '../roles/roles.module.js';
import { LegacyW8Controller } from './legacy-w8.controller.js';
import { LegacyW8Repository } from './legacy-w8.repository.js';
import { LegacyW8Service } from './legacy-w8.service.js';

@Module({
  imports: [RolesModule],
  controllers: [LegacyW8Controller],
  providers: [LegacyW8Repository, LegacyW8Service],
  exports: [LegacyW8Repository],
})
export class LegacyW8Module {}
