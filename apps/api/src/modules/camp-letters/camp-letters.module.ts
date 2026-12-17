import { Module } from '@nestjs/common';

import { CampDocumentsModule } from '../documents/documents.module.ts';
import { OrganisationsModule } from '../organisations/organisations.module.ts';
import { AdminCampLetterController } from './admin/admin-camp-letter.controller.ts';
import { AdminCampLetterService } from './admin/services/admin-camp-letter.service.ts';
import { PortalCampLetterController } from './portal/portal-camp-letter.controller.ts';
import { PortalCampLetterService } from './portal/services/portal-camp-letter.service.ts';
import { ShareLinkCampLetterService } from './share-link/services/share-link-camp-letter.service.ts';
import { ShareLinkCampLetterController } from './share-link/share-link-camp-letter.controller.ts';

@Module({
  imports: [CampDocumentsModule, OrganisationsModule],
  controllers: [AdminCampLetterController, PortalCampLetterController, ShareLinkCampLetterController],
  providers: [AdminCampLetterService, PortalCampLetterService, ShareLinkCampLetterService],
  exports: [AdminCampLetterService, PortalCampLetterService, ShareLinkCampLetterService],
})
export class CampLettersModule {}
