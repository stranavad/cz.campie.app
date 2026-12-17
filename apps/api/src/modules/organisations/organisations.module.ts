import { Module } from '@nestjs/common';

import { AdminsModule } from '../admins/admins.module.ts';
import { CampsModule } from '../camps/camps.module.ts';
import { ApiKeyController } from './api-keys/api-key.controller.ts';
import { ApiKeyService } from './api-keys/services/api-key.service.ts';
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
import { ConsentDocumentWebhookAssemblers } from './webhooks/assemblers/consent-document-webhook.assemblers.ts';
import { HealthLetterWebhookAssemblers } from './webhooks/assemblers/health-letter-webhook.assemblers.ts';
import { PaymentWebhookAssemblers } from './webhooks/assemblers/payment-webhook.assemblers.ts';
import { RegistrationWebhookAssemblers } from './webhooks/assemblers/registration-webhook.assemblers.ts';
import { WebhookAssemblerContext } from './webhooks/assemblers/webhook-assembler.context.ts';
import { WebhookDeliveryService } from './webhooks/services/webhook-delivery.service.ts';
import { WebhookDispatchService } from './webhooks/services/webhook-dispatch.service.ts';
import { WebhookPayloadAssemblerService } from './webhooks/services/webhook-payload-assembler.service.ts';
import { WebhookService } from './webhooks/services/webhook.service.ts';
import { WebhookController } from './webhooks/webhook.controller.ts';
import {
  DeliverWebhookHandler,
  SendWebhookAutoPausedAlertHandler,
  SendWebhookSensitiveEnabledAlertHandler,
} from './webhooks/webhook.handlers.ts';

@Module({
  imports: [AdminsModule, CampsModule],
  controllers: [
    OrganisationController,
    PublicOrganisationController,
    OrganisationSettingsController,
    PublicLogoController,
    PaymentGatewayController,
    ApiKeyController,
    SetupProgressController,
    SupportAccessController,
    AuditLogController,
    OrganisationFullExportController,
    WebhookController,
  ],
  providers: [
    OrganisationService,
    OrganisationSettingsService,
    OrganisationFullExportService,
    OrganisationFullExportBuilderService,
    SendFullExportAlertHandler,
    BuildOrganisationFullExportHandler,
    PaymentGatewayService,
    ApiKeyService,
    SetupProgressService,
    SupportAccessService,
    AuditLogService,
    AuditEntryService,
    LogoService,
    OrganisationSignedUpHandler,
    WebhookService,
    WebhookDispatchService,
    WebhookDeliveryService,
    WebhookAssemblerContext,
    RegistrationWebhookAssemblers,
    PaymentWebhookAssemblers,
    ConsentDocumentWebhookAssemblers,
    HealthLetterWebhookAssemblers,
    WebhookPayloadAssemblerService,
    SendWebhookSensitiveEnabledAlertHandler,
    SendWebhookAutoPausedAlertHandler,
    DeliverWebhookHandler,
  ],
  exports: [
    OrganisationService,
    OrganisationFullExportService,
    PaymentGatewayService,
    ApiKeyService,
    AuditEntryService,
    WebhookService,
    WebhookDispatchService,
    WebhookDeliveryService,
    WebhookPayloadAssemblerService,
  ],
})
export class OrganisationsModule {}
