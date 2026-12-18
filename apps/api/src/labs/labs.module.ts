import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { PermissionsModule } from '../permissions/permissions.module.js';
import { RolesModule } from '../roles/roles.module.js';
import { LabsController } from './labs.controller.js';
import { LabsRepository } from './labs.repository.js';
import { LabsService } from './labs.service.js';

@Module({
  imports: [RolesModule, NotificationsModule, PermissionsModule],
  controllers: [LabsController],
  providers: [LabsRepository, LabsService],
  exports: [LabsService],
})
export class LabsModule {}
