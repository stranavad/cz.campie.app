import { Module } from '@nestjs/common';

import { CampsModule } from '../camps/camps.module.ts';
import { ConsentsModule } from '../consents/consents.module.ts';
import { CampDocumentsModule } from '../documents/documents.module.ts';
import { RegistrationsModule } from '../registrations/registrations.module.ts';
import { PrintoutsController } from './printouts.controller.ts';
import { ClinicalPrintoutsService } from './services/clinical-printouts.service.ts';
import { PrintoutsService } from './services/printouts.service.ts';

@Module({
  imports: [CampsModule, RegistrationsModule, ConsentsModule, CampDocumentsModule],
  controllers: [PrintoutsController],
  providers: [PrintoutsService, ClinicalPrintoutsService],
  exports: [PrintoutsService, ClinicalPrintoutsService],
})
export class PrintoutsModule {}
