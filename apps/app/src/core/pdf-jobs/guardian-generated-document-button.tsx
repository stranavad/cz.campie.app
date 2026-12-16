import { useTranslation } from 'react-i18next';

import type { GeneratedDocumentTemplate } from '@repo/schema/documents';

import { PdfJobButton } from '@/core/pdf-jobs/pdf-job-button';
import { pdfJobsService } from '@/core/pdf-jobs/pdf-jobs.service';

interface GuardianGeneratedDocumentButtonProps {
  registrationId: string;
  participantId: string;
  template: GeneratedDocumentTemplate;
  label?: string;
  variant?: 'default' | 'outline' | 'secondary';
  size?: 'default' | 'sm';
  className?: string;
}

export function GuardianGeneratedDocumentButton({
  registrationId,
  participantId,
  template,
  label,
  variant = 'outline',
  size = 'sm',
  className,
}: GuardianGeneratedDocumentButtonProps) {
  const { t } = useTranslation('common');

  return (
    <PdfJobButton
      label={label ?? t(`pdfJob.templates.${template}`)}
      scopeKey={['guardian', registrationId, participantId, template]}
      start={() => pdfJobsService.requestGuardianGeneratedDocument(registrationId, participantId, template)}
      poll={(jobId, signal) => pdfJobsService.getGuardianJob(registrationId, jobId, signal)}
      variant={variant}
      size={size}
      className={className}
    />
  );
}
