import { useTranslation } from 'react-i18next';

import type { ConfirmationDocumentKind } from '@repo/schema/documents';

import { PdfJobButton } from '@/core/pdf-jobs/pdf-job-button';
import { pdfJobsService } from '@/core/pdf-jobs/pdf-jobs.service';

interface AdminConfirmationPdfButtonProps {
  organisationId: string;
  participantId: string;
  kind: ConfirmationDocumentKind;
  // Pass confirmation.updatedAt so saving edits resets any stale download link immediately.
  versionKey?: string;
  label?: string;
  variant?: 'default' | 'outline' | 'secondary';
  size?: 'default' | 'sm';
  className?: string;
}

export function AdminConfirmationPdfButton({
  organisationId,
  participantId,
  kind,
  versionKey = '',
  label,
  variant = 'outline',
  size = 'sm',
  className,
}: AdminConfirmationPdfButtonProps) {
  const { t } = useTranslation('common');

  return (
    <PdfJobButton
      label={label ?? t(`pdfJob.confirmations.${kind}`)}
      scopeKey={['admin-confirmation', organisationId, participantId, kind, versionKey]}
      start={() => pdfJobsService.requestAdminConfirmation(organisationId, participantId, kind)}
      poll={(jobId, signal) => pdfJobsService.getAdminJob(organisationId, jobId, signal)}
      variant={variant}
      size={size}
      className={className}
    />
  );
}
