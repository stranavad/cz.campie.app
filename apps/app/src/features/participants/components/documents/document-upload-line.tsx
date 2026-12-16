import { useTranslation } from 'react-i18next';

import type { AdminUpload } from '@repo/schema/documents';
import { czechDateTime } from '@repo/schema/shared';

import { Button } from '@/components/ui/button';

interface DocumentUploadLineProps {
  upload: AdminUpload;
  canOpenHealth: boolean;
  onOpenUpload: (uploadId: string) => void;
  isOpeningUpload: boolean;
}

// One hand-in: when and by whom, its state and note, and its file or that it came on paper. Health-flagged
// files open via an audited button for admins with Health read, and show no link without it.
export function DocumentUploadLine({ upload, canOpenHealth, onOpenUpload, isOpeningUpload }: DocumentUploadLineProps) {
  const { t } = useTranslation('participants');

  return (
    <li className="flex flex-wrap gap-x-2 gap-y-0.5 text-[13px] text-muted-foreground">
      <span>
        {t('documents.handedIn', {
          date: czechDateTime(upload.uploadedAt),
          by: upload.byAdmin ? t('documents.byAdmin') : (upload.uploadedBy ?? ''),
        })}
      </span>
      <span>{t(`documents.statuses.${upload.status}`)}</span>
      {upload.note === null ? null : <span className="text-foreground">{upload.note}</span>}
      {!upload.hasFile ? (
        upload.status === 'cleared' ? null : (
          <span>{t('documents.onPaper')}</span>
        )
      ) : upload.file !== null ? (
        <a href={upload.file.url} target="_blank" rel="noreferrer" className="font-semibold text-foreground underline">
          {t('documents.open')}
        </a>
      ) : canOpenHealth ? (
        <Button
          type="button"
          variant="link"
          size="sm"
          className="text-[13px]"
          disabled={isOpeningUpload}
          onClick={() => onOpenUpload(upload.id)}
        >
          {t('documents.open')}
        </Button>
      ) : null}
    </li>
  );
}
