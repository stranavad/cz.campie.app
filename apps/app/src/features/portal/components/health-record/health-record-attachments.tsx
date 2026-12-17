import { CameraIcon, FileDownIcon, FileUpIcon, PaperclipIcon, Trash2Icon } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  HEALTH_ATTACHMENT_LABEL_MAX,
  HEALTH_ATTACHMENT_MAX_COUNT,
  type HealthAttachmentsState,
  type HealthRecordAttachment,
} from '@repo/schema/health';

import { FileButton } from '@/components/file-button';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  useDownloadHealthAttachmentMutation,
  useRemoveHealthAttachmentMutation,
  useUploadHealthAttachmentMutation,
} from '@/features/portal/api/portal.queries';
import {
  HEALTH_ATTACHMENT_FILE_ACCEPT,
  HEALTH_ATTACHMENT_PHOTO_ACCEPT,
} from '@/features/portal/components/health-record/health-record.constant';
import { failureCodeOf, formatFileSize } from '@/features/portal/components/health-record/health-record.helper';
import { StatusMessage } from '@/features/portal/components/shared/status-message';
import { toast } from '@/lib/toast';

interface HealthRecordAttachmentsProps {
  registrationId: string;
  participantId: string;
  state: HealthAttachmentsState;
  attachments: readonly HealthRecordAttachment[];
  readOnly: boolean;
}

// Medical attachments for one Participant: encrypted uploads with optional description, download and delete.
export function HealthRecordAttachments({
  registrationId,
  participantId,
  state,
  attachments,
  readOnly,
}: HealthRecordAttachmentsProps) {
  const { t } = useTranslation('portal');
  const { t: tCommon } = useTranslation();
  const labelId = useId();
  const hintId = useId();
  const [label, setLabel] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const uploadMutation = useUploadHealthAttachmentMutation(registrationId);
  const downloadMutation = useDownloadHealthAttachmentMutation();
  const removeMutation = useRemoveHealthAttachmentMutation(registrationId);

  if (state === 'off' && attachments.length === 0) {
    return null;
  }

  const limitReached = attachments.length >= HEALTH_ATTACHMENT_MAX_COUNT;
  const uploading = uploadMutation.isPending;

  const onChooseFile = async (file: File) => {
    setErrorText(null);

    try {
      await uploadMutation.mutateAsync({
        params: { registrationId, participantId },
        file,
        body: label.trim() === '' ? {} : { label: label.trim() },
      });
      setLabel('');
      toast.success(tCommon('toast.saved'), { id: 'portal-health-attachments' });
    } catch (error) {
      setErrorText(t(`healthRecord.failure.${failureCodeOf(error)}`));
    }
  };

  const onDownload = async (attachmentId: string) => {
    setErrorText(null);

    try {
      const link = await downloadMutation.mutateAsync({ registrationId, participantId, attachmentId });
      window.open(link.url, '_blank', 'noopener,noreferrer');
    } catch (error) {
      setErrorText(t(`healthRecord.failure.${failureCodeOf(error)}`));
    }
  };

  const onRemove = async (attachmentId: string) => {
    setErrorText(null);

    try {
      await removeMutation.mutateAsync({ registrationId, participantId, attachmentId });
      toast.success(tCommon('toast.saved'), { id: 'portal-health-attachments' });
    } catch (error) {
      setErrorText(t(`healthRecord.failure.${failureCodeOf(error)}`));
    }
  };

  return (
    <Card className="flex flex-col gap-4 p-4.5">
      <h2 className="text-heading">{t('healthRecord.sections.attachments')}</h2>
      {readOnly ? null : (
        <p className="text-sm text-muted-foreground">
          {t('healthRecord.attachments.intro', { max: HEALTH_ATTACHMENT_MAX_COUNT })}
        </p>
      )}
      {attachments.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {readOnly ? t('healthRecord.readonly.noAttachments') : t('healthRecord.attachments.empty')}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {attachments.map((attachment) => (
            <li
              key={attachment.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border-subtle bg-muted/40 px-3.5 py-2.5"
            >
              <div className="flex min-w-0 flex-1 items-start gap-2.5">
                <PaperclipIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <div className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-semibold">{attachment.label ?? attachment.fileName}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {attachment.label === null
                      ? formatFileSize(attachment.size)
                      : `${attachment.fileName} - ${formatFileSize(attachment.size)}`}
                  </span>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={downloadMutation.isPending}
                  onClick={() => void onDownload(attachment.id)}
                >
                  <FileDownIcon aria-hidden="true" />
                  {t('healthRecord.attachments.download')}
                </Button>
                {readOnly ? null : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={removeMutation.isPending}
                    aria-label={t('healthRecord.attachments.remove')}
                    onClick={() => void onRemove(attachment.id)}
                  >
                    <Trash2Icon aria-hidden="true" />
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {readOnly || state === 'off' ? null : limitReached ? (
        <p className="text-sm text-muted-foreground">
          {t('healthRecord.attachments.limitReached', { max: HEALTH_ATTACHMENT_MAX_COUNT })}
        </p>
      ) : (
        <div className="flex flex-col gap-3 border-t border-border-subtle pt-3">
          <Field>
            <FieldLabel htmlFor={labelId}>{t('healthRecord.attachments.label')}</FieldLabel>
            <Input
              id={labelId}
              value={label}
              maxLength={HEALTH_ATTACHMENT_LABEL_MAX}
              placeholder={t('healthRecord.attachments.labelPlaceholder')}
              disabled={uploading}
              onChange={(event) => setLabel(event.target.value)}
            />
          </Field>
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap gap-2">
              <FileButton
                label={uploading ? t('healthRecord.attachments.uploading') : t('healthRecord.attachments.takePhoto')}
                icon={<CameraIcon aria-hidden="true" />}
                variant="brand"
                accept={HEALTH_ATTACHMENT_PHOTO_ACCEPT}
                capture="environment"
                disabled={uploading}
                describedBy={hintId}
                onFile={(file) => void onChooseFile(file)}
                className="flex-1 sm:flex-none"
              />
              <FileButton
                label={uploading ? t('healthRecord.attachments.uploading') : t('healthRecord.attachments.chooseFile')}
                icon={<FileUpIcon aria-hidden="true" />}
                variant="outline"
                accept={HEALTH_ATTACHMENT_FILE_ACCEPT}
                disabled={uploading}
                describedBy={hintId}
                onFile={(file) => void onChooseFile(file)}
                className="flex-1 sm:flex-none"
              />
            </div>
            <p id={hintId} className="text-[13px] text-muted-foreground">
              {t('healthRecord.attachments.uploadHint')}
            </p>
          </div>
        </div>
      )}
      {errorText === null ? null : <StatusMessage tone="danger">{errorText}</StatusMessage>}
    </Card>
  );
}
