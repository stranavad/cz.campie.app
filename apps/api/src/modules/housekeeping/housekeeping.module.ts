import { Module } from '@nestjs/common';

import { CampDocumentsModule } from '../documents/documents.module.ts';
import { RegistrationsModule } from '../registrations/registrations.module.ts';
import { VedouciModule } from '../vedouci/vedouci.module.ts';
import { HousekeepingHandler, OrganisationHousekeepingHandler } from './housekeeping.handlers.ts';
import { HousekeepingService } from './services/housekeeping.service.ts';

@Module({
  imports: [RegistrationsModule, CampDocumentsModule, VedouciModule],
  providers: [HousekeepingService, HousekeepingHandler, OrganisationHousekeepingHandler],
})
export class HousekeepingModule {}
