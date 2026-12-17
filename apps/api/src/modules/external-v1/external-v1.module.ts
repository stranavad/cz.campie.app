import { Module } from '@nestjs/common';

import { CampsModule } from '../camps/camps.module.ts';
import { RegistrationsModule } from '../registrations/registrations.module.ts';
import { ExternalV1CampsController } from './external-v1-camps.controller.ts';
import { ExternalV1CardPaymentsController } from './external-v1-card-payments.controller.ts';
import { ExternalV1DocsController } from './external-v1-docs.controller.ts';
import { ExternalV1RegistrationsController } from './external-v1-registrations.controller.ts';
import { ExternalV1DocsService } from './services/external-v1-docs.service.ts';
import { ExternalV1Service } from './services/external-v1.service.ts';

@Module({
  imports: [CampsModule, RegistrationsModule],
  controllers: [
    ExternalV1CampsController,
    ExternalV1RegistrationsController,
    ExternalV1CardPaymentsController,
    ExternalV1DocsController,
  ],
  providers: [ExternalV1Service, ExternalV1DocsService],
  exports: [ExternalV1Service],
})
export class ExternalV1Module {}
