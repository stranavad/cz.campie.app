import { Global, Module } from '@nestjs/common';

import { AdminRepository } from './admins/admin/admin.repository.ts';
import { EmailChangeRepository } from './admins/email-change/email-change.repository.ts';
import { EmailVerificationRepository } from './admins/email-verification/email-verification.repository.ts';
import { InvitationRepository } from './admins/invitation/invitation.repository.ts';
import { MembershipRepository } from './admins/membership/membership.repository.ts';
import { PasswordResetRepository } from './admins/password-reset/password-reset.repository.ts';
import { TotpCredentialRepository } from './admins/totp-credential/totp-credential.repository.ts';
import { AuditEntryRepository } from './audit/audit-entry/audit-entry.repository.ts';
import { PlatformAuditEntryRepository } from './audit/platform-audit-entry/platform-audit-entry.repository.ts';
import { CampLetterShareLinkRepository } from './camp-letters/camp-letter-share-link/camp-letter-share-link.repository.ts';
import { CampLetterRepository } from './camp-letters/camp-letter/camp-letter.repository.ts';
import { CampEmailTextRepository } from './camps/camp-email-text/camp-email-text.repository.ts';
import { CampRepository } from './camps/camp/camp.repository.ts';
import { DiscountCodeRepository } from './camps/discount-code/discount-code.repository.ts';
import { RegistrationFormRepository } from './camps/registration-form/registration-form.repository.ts';
import { TurnusCleanupRepository } from './camps/turnus-cleanup/turnus-cleanup.repository.ts';
import { TurnusRepository } from './camps/turnus/turnus.repository.ts';
import { ConsentSignatureRepository } from './consents/consent-signature/consent-signature.repository.ts';
import { ConsentRepository } from './consents/consent/consent.repository.ts';
import { ProblemReportRepository } from './console/problem-report/problem-report.repository.ts';
import { AttendanceConfirmationRepository } from './documents/attendance-confirmation/attendance-confirmation.repository.ts';
import { DocumentTypeRepository } from './documents/document-type/document-type.repository.ts';
import { DocumentUploadRepository } from './documents/document-upload/document-upload.repository.ts';
import { GeneratedPdfJobRepository } from './documents/pdf-job/generated-pdf-job.repository.ts';
import { MailStatisticsRepository } from './emails/mail-statistics/mail-statistics.repository.ts';
import { TurnusMessageRepository } from './emails/turnus-message/turnus-message.repository.ts';
import { UndeliverableEmailRepository } from './emails/undeliverable-email/undeliverable-email.repository.ts';
import { FileRepository } from './files/file/file.repository.ts';
import { HealthFormRepository } from './health/health-form/health-form.repository.ts';
import { HealthLogRepository } from './health/health-log/health-log.repository.ts';
import { HealthRecordRepository } from './health/health-record/health-record.repository.ts';
import { OddilRepository } from './oddily/oddil/oddil.repository.ts';
import { OperatorRepository } from './operators/operator/operator.repository.ts';
import { ApiKeyRepository } from './organisations/api-key/api-key.repository.ts';
import { LegalAcceptanceRepository } from './organisations/legal-acceptance/legal-acceptance.repository.ts';
import { OrganisationFullExportRepository } from './organisations/organisation-full-export/organisation-full-export.repository.ts';
import { OrganisationKeyRepository } from './organisations/organisation-key/organisation-key.repository.ts';
import { OrganisationRepository } from './organisations/organisation/organisation.repository.ts';
import { PaymentGatewayAccountRepository } from './organisations/payment-gateway-account/payment-gateway-account.repository.ts';
import { SupportGrantRepository } from './organisations/support-grant/support-grant.repository.ts';
import { WebhookDeliveryRepository } from './organisations/webhook-delivery/webhook-delivery.repository.ts';
import { WebhookRepository } from './organisations/webhook/webhook.repository.ts';
import { OrganisationUsageRepository } from './platform/organisation-usage/organisation-usage.repository.ts';
import { CardPaymentRepository } from './registrations/card-payment/card-payment.repository.ts';
import { ClaimedDiscountVerificationRepository } from './registrations/claimed-discount-verification/claimed-discount-verification.repository.ts';
import { ErasureRepository } from './registrations/erasure/erasure.repository.ts';
import { GuardianEmailChangeRepository } from './registrations/guardian-email-change/guardian-email-change.repository.ts';
import { InvoiceRequestRepository } from './registrations/invoice-request/invoice-request.repository.ts';
import { ParticipantExportRepository } from './registrations/participant-export/participant-export.repository.ts';
import { PaymentRepository } from './registrations/payment/payment.repository.ts';
import { PriceAdjustmentRepository } from './registrations/price-adjustment/price-adjustment.repository.ts';
import { RegistrationRepository } from './registrations/registration/registration.repository.ts';
import { AdminSessionRepository } from './sessions/admin-session/admin-session.repository.ts';
import { GuardianLoginLinkRepository } from './sessions/guardian-login-link/guardian-login-link.repository.ts';
import { GuardianSessionRepository } from './sessions/guardian-session/guardian-session.repository.ts';
import { VedouciExportRepository } from './vedouci/vedouci-export/vedouci-export.repository.ts';
import { VedouciRepository } from './vedouci/vedouci/vedouci.repository.ts';

const REPOSITORIES = [
  OrganisationRepository,
  ApiKeyRepository,
  OrganisationFullExportRepository,
  OrganisationKeyRepository,
  PaymentGatewayAccountRepository,
  SupportGrantRepository,
  WebhookRepository,
  WebhookDeliveryRepository,
  ProblemReportRepository,
  CardPaymentRepository,
  ErasureRepository,
  ConsentRepository,
  ConsentSignatureRepository,
  AttendanceConfirmationRepository,
  DocumentTypeRepository,
  DocumentUploadRepository,
  GeneratedPdfJobRepository,
  LegalAcceptanceRepository,
  AdminRepository,
  MembershipRepository,
  InvitationRepository,
  EmailVerificationRepository,
  EmailChangeRepository,
  PasswordResetRepository,
  TotpCredentialRepository,
  OperatorRepository,
  AdminSessionRepository,
  GuardianSessionRepository,
  GuardianLoginLinkRepository,
  AuditEntryRepository,
  PlatformAuditEntryRepository,
  FileRepository,
  MailStatisticsRepository,
  OrganisationUsageRepository,
  TurnusMessageRepository,
  UndeliverableEmailRepository,
  CampRepository,
  CampEmailTextRepository,
  CampLetterRepository,
  CampLetterShareLinkRepository,
  TurnusCleanupRepository,
  TurnusRepository,
  DiscountCodeRepository,
  RegistrationFormRepository,
  HealthFormRepository,
  HealthLogRepository,
  HealthRecordRepository,
  OddilRepository,
  RegistrationRepository,
  InvoiceRequestRepository,
  PaymentRepository,
  PriceAdjustmentRepository,
  GuardianEmailChangeRepository,
  ClaimedDiscountVerificationRepository,
  ParticipantExportRepository,
  VedouciExportRepository,
  VedouciRepository,
];

@Global()
@Module({
  providers: REPOSITORIES,
  exports: REPOSITORIES,
})
export class RepositoriesModule {}
