import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { PermissionsModule } from '../permissions/permissions.module.js';
import { RolesModule } from '../roles/roles.module.js';
import { PrescriptionsController } from './prescriptions.controller.js';
import { PrescriptionsRepository } from './prescriptions.repository.js';
import { PrescriptionsService } from './prescriptions.service.js';

@Module({
  imports: [RolesModule, NotificationsModule, PermissionsModule],
  controllers: [PrescriptionsController],
  providers: [PrescriptionsRepository, PrescriptionsService],
  exports: [PrescriptionsService],
})
export class PrescriptionsModule {}
