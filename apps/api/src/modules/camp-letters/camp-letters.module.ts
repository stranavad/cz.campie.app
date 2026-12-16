import { Module } from '@nestjs/common';

import { PortalCampLetterController } from './portal/portal-camp-letter.controller.ts';
import { PortalCampLetterService } from './portal/services/portal-camp-letter.service.ts';
import { ShareLinkCampLetterService } from './share-link/services/share-link-camp-letter.service.ts';
import { ShareLinkCampLetterController } from './share-link/share-link-camp-letter.controller.ts';

@Module({
  controllers: [PortalCampLetterController, ShareLinkCampLetterController],
  providers: [PortalCampLetterService, ShareLinkCampLetterService],
  exports: [PortalCampLetterService, ShareLinkCampLetterService],
})
export class CampLettersModule {}
