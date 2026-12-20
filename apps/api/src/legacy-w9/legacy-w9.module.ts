import { Module } from '@nestjs/common';
import { LegacyW8Module } from '../legacy-w8/legacy-w8.module.js';
import { RolesModule } from '../roles/roles.module.js';
import { AttachmentStorageRepository } from './attachment-storage.repository.js';
import { LegacyW9Controller } from './legacy-w9.controller.js';
import { LegacyW9Repository } from './legacy-w9.repository.js';
import { LegacyW9Service } from './legacy-w9.service.js';

@Module({
  imports: [RolesModule, LegacyW8Module],
  controllers: [LegacyW9Controller],
  providers: [AttachmentStorageRepository, LegacyW9Repository, LegacyW9Service],
  exports: [LegacyW9Repository],
})
export class LegacyW9Module {}
