import { Module } from '@nestjs/common';

import { CampsModule } from '../camps/camps.module.ts';
import { ConsentsModule } from '../consents/consents.module.ts';
import { CampDocumentsModule } from '../documents/documents.module.ts';
import { RegistrationsModule } from '../registrations/registrations.module.ts';
import { PrintoutsController } from './printouts.controller.ts';
import { PrintoutsService } from './services/printouts.service.ts';

@Module({
  imports: [CampsModule, RegistrationsModule, ConsentsModule, CampDocumentsModule],
  controllers: [PrintoutsController],
  providers: [PrintoutsService],
  exports: [PrintoutsService],
})
export class PrintoutsModule {}
