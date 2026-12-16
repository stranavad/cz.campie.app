import { Module } from '@nestjs/common';

import { AdminsModule } from '../admins/admins.module.ts';
import { CampsModule } from '../camps/camps.module.ts';
import { AuditLogController } from './audit-log/audit-log.controller.ts';
import { AuditEntryService } from './audit-log/services/audit-entry.service.ts';
import { AuditLogService } from './audit-log/services/audit-log.service.ts';
import { BuildOrganisationFullExportHandler, SendFullExportAlertHandler } from './full-export/full-export.handlers.ts';
import { OrganisationFullExportController } from './full-export/organisation-full-export.controller.ts';
import { OrganisationFullExportBuilderService } from './full-export/services/organisation-full-export-builder.service.ts';
import { OrganisationFullExportService } from './full-export/services/organisation-full-export.service.ts';
import { PublicLogoController } from './logo/public-logo.controller.ts';
import { LogoService } from './logo/services/logo.service.ts';
import { OrganisationSettingsController } from './organisation-settings/organisation-settings.controller.ts';
import { OrganisationSettingsService } from './organisation-settings/services/organisation-settings.service.ts';
import { OrganisationSignedUpHandler } from './organisation/organisation-signed-up.handler.ts';
import { OrganisationController } from './organisation/organisation.controller.ts';
import { PublicOrganisationController } from './organisation/public-organisation.controller.ts';
import { OrganisationService } from './organisation/services/organisation.service.ts';
import { PaymentGatewayController } from './payment-gateway/payment-gateway.controller.ts';
import { PaymentGatewayService } from './payment-gateway/services/payment-gateway.service.ts';
import { SetupProgressService } from './setup-progress/services/setup-progress.service.ts';
import { SetupProgressController } from './setup-progress/setup-progress.controller.ts';
import { SupportAccessService } from './support-access/services/support-access.service.ts';
import { SupportAccessController } from './support-access/support-access.controller.ts';

@Module({
  imports: [AdminsModule, CampsModule],
  controllers: [
    OrganisationController,
    PublicOrganisationController,
    OrganisationSettingsController,
    PublicLogoController,
    PaymentGatewayController,
    SetupProgressController,
    SupportAccessController,
    AuditLogController,
    OrganisationFullExportController,
  ],
  providers: [
    OrganisationService,
    OrganisationSettingsService,
    OrganisationFullExportService,
    OrganisationFullExportBuilderService,
    SendFullExportAlertHandler,
    BuildOrganisationFullExportHandler,
    PaymentGatewayService,
    SetupProgressService,
    SupportAccessService,
    AuditLogService,
    AuditEntryService,
    LogoService,
    OrganisationSignedUpHandler,
  ],
  exports: [OrganisationService, OrganisationFullExportService, PaymentGatewayService, AuditEntryService],
})
export class OrganisationsModule {}
