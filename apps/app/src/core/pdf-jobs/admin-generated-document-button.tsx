import { useTranslation } from 'react-i18next';

import type { GeneratedDocumentTemplate } from '@repo/schema/documents';

import { PdfJobButton } from '@/core/pdf-jobs/pdf-job-button';
import { pdfJobsService } from '@/core/pdf-jobs/pdf-jobs.service';

interface AdminGeneratedDocumentButtonProps {
  organisationId: string;
  participantId: string;
  template: GeneratedDocumentTemplate;
  label?: string;
  variant?: 'default' | 'outline' | 'secondary';
  size?: 'default' | 'sm';
  className?: string;
}

export function AdminGeneratedDocumentButton({
  organisationId,
  participantId,
  template,
  label,
  variant = 'outline',
  size = 'sm',
  className,
}: AdminGeneratedDocumentButtonProps) {
  const { t } = useTranslation('common');

  return (
    <PdfJobButton
      label={label ?? t(`pdfJob.templates.${template}`)}
      scopeKey={['admin', organisationId, participantId, template]}
      start={() => pdfJobsService.requestAdminGeneratedDocument(organisationId, participantId, template)}
      poll={(jobId, signal) => pdfJobsService.getAdminJob(organisationId, jobId, signal)}
      variant={variant}
      size={size}
      className={className}
    />
  );
}
