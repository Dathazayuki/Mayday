import { Module } from '@nestjs/common';
import { RolesModule } from '../roles/roles.module.js';
import { Aas7Controller } from './aas7.controller.js';
import { Aas7Repository } from './aas7.repository.js';
import { Aas7Service } from './aas7.service.js';

@Module({
  imports: [RolesModule],
  controllers: [Aas7Controller],
  providers: [Aas7Repository, Aas7Service],
  exports: [Aas7Repository],
})
export class Aas7Module {}
