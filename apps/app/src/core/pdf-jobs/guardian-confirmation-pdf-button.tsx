import { useTranslation } from 'react-i18next';

import type { ConfirmationDocumentKind } from '@repo/schema/documents';

import { PdfJobButton } from '@/core/pdf-jobs/pdf-job-button';
import { pdfJobsService } from '@/core/pdf-jobs/pdf-jobs.service';

interface GuardianConfirmationPdfButtonProps {
  registrationId: string;
  participantId: string;
  kind: ConfirmationDocumentKind;
  versionKey?: string;
  label?: string;
  variant?: 'default' | 'outline' | 'secondary';
  size?: 'default' | 'sm';
  className?: string;
}

export function GuardianConfirmationPdfButton({
  registrationId,
  participantId,
  kind,
  versionKey = '',
  label,
  variant = 'outline',
  size = 'sm',
  className,
}: GuardianConfirmationPdfButtonProps) {
  const { t } = useTranslation('common');

  return (
    <PdfJobButton
      label={label ?? t(`pdfJob.confirmations.${kind}`)}
      scopeKey={['guardian-confirmation', registrationId, participantId, kind, versionKey]}
      start={() => pdfJobsService.requestGuardianConfirmation(registrationId, participantId, kind)}
      poll={(jobId, signal) => pdfJobsService.getGuardianJob(registrationId, jobId, signal)}
      variant={variant}
      size={size}
      className={className}
    />
  );
}
