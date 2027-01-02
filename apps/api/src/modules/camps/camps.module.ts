import { Module } from '@nestjs/common';

import { MailNotificationsModule } from '../emails/emails.module.ts';
import { CampBrandingController } from './camp-branding/camp-branding.controller.ts';
import { CampBrandingService } from './camp-branding/services/camp-branding.service.ts';
import { CampEmailController } from './camp-email/camp-email.controller.ts';
import { SendTestCampEmailHandler } from './camp-email/send-test-email.handler.ts';
import { CampEmailService } from './camp-email/services/camp-email.service.ts';
import { CampPhotoController } from './camp-photo/camp-photo.controller.ts';
import { PublicCampPhotoController } from './camp-photo/public-camp-photo.controller.ts';
import { CampPhotoService } from './camp-photo/services/camp-photo.service.ts';
import { CampController } from './camp/camp.controller.ts';
import { PublicCampController } from './camp/public-camp.controller.ts';
import { CampService } from './camp/services/camp.service.ts';
import { TurnusCleanupService } from './cleanup/services/turnus-cleanup.service.ts';
import { TurnusCleanupReminderHandler } from './cleanup/turnus-cleanup-reminder.handler.ts';
import { TurnusCleanupController } from './cleanup/turnus-cleanup.controller.ts';
import { DiscountCodeController } from './discount-code/discount-code.controller.ts';
import { DiscountCodeService } from './discount-code/services/discount-code.service.ts';
import { PrivacyNoticeController } from './privacy-notice/privacy-notice.controller.ts';
import { PublicPrivacyNoticeController } from './privacy-notice/public-privacy-notice.controller.ts';
import { PrivacyNoticeService } from './privacy-notice/services/privacy-notice.service.ts';
import { PublicRegistrationFormController } from './registration-form/public-registration-form.controller.ts';
import { RegistrationFormController } from './registration-form/registration-form.controller.ts';
import { PricePreviewService } from './registration-form/services/price-preview.service.ts';
import { RegistrationFormService } from './registration-form/services/registration-form.service.ts';
import { TurnusService } from './turnus/services/turnus.service.ts';
import { TurnusController } from './turnus/turnus.controller.ts';

@Module({
  imports: [MailNotificationsModule],
  controllers: [
    CampController,
    PublicCampController,
    CampBrandingController,
    CampPhotoController,
    PublicCampPhotoController,
    TurnusController,
    TurnusCleanupController,
    DiscountCodeController,
    RegistrationFormController,
    PublicRegistrationFormController,
    PrivacyNoticeController,
    PublicPrivacyNoticeController,
    CampEmailController,
  ],
  providers: [
    CampService,
    CampBrandingService,
    CampPhotoService,
    TurnusService,
    TurnusCleanupService,
    TurnusCleanupReminderHandler,
    DiscountCodeService,
    RegistrationFormService,
    PrivacyNoticeService,
    PricePreviewService,
    CampEmailService,
    SendTestCampEmailHandler,
    PricePreviewService,
  ],
  exports: [
    CampService,
    CampBrandingService,
    TurnusService,
    TurnusCleanupService,
    DiscountCodeService,
    RegistrationFormService,
    PrivacyNoticeService,
    PricePreviewService,
    CampEmailService,
  ],
})
export class CampsModule {}
