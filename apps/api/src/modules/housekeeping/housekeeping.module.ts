import { Module } from '@nestjs/common';

import { CampsModule } from '../camps/camps.module.ts';
import { CampDocumentsModule } from '../documents/documents.module.ts';
import { OrganisationsModule } from '../organisations/organisations.module.ts';
import { RegistrationsModule } from '../registrations/registrations.module.ts';
import { VedouciModule } from '../vedouci/vedouci.module.ts';
import { HousekeepingHandler, OrganisationHousekeepingHandler } from './housekeeping.handlers.ts';
import { HousekeepingService } from './services/housekeeping.service.ts';

@Module({
  imports: [CampsModule, OrganisationsModule, RegistrationsModule, CampDocumentsModule, VedouciModule],
  providers: [HousekeepingService, HousekeepingHandler, OrganisationHousekeepingHandler],
})
export class HousekeepingModule {}
