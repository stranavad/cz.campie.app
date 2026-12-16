import { FileTextIcon, HeartPulseIcon, PaperclipIcon, PencilIcon, RotateCcwIcon, Trash2Icon } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { chosenOption, type AnswerValue, type FormField } from '@repo/schema/form-engine';
import {
  HEALTH_ATTACHMENT_CONTENT_TYPES,
  HEALTH_ATTACHMENT_LABEL_MAX,
  HEALTH_ATTACHMENT_MAX_COUNT,
  type AdminParticipantHealthRecordDetail,
} from '@repo/schema/health';
import { czechDate, czechDateTime } from '@repo/schema/shared';

import { FileButton } from '@/components/file-button';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DescriptionItem, DescriptionList } from '@/components/ui/description-list';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  useAdminHealthAttachmentMutations,
  useMarkHealthRecordOnPaperMutation,
  useReopenHealthRecordMutation,
  useSaveAdminHealthRecordMutation,
} from '@/features/health/api/health.queries';
import { AdminHealthRecordEditor } from '@/features/health/components/admin-health-record-editor';
import { ReopenHealthRecordDialog } from '@/features/health/components/reopen-health-record-dialog';
import {
  groupAdminHealthFields,
  healthFailureKeyOf,
  statusKeyOf,
} from '@/features/health/helpers/health-triage.helper';

interface HealthRecordSectionProps {
  organisationId: string;
  detail: AdminParticipantHealthRecordDetail;
  canWrite: boolean;
}

const ATTACHMENT_ACCEPT = HEALTH_ATTACHMENT_CONTENT_TYPES.join(',');

// Visually distinct E10 Zdravotní list section: read-only clinical overview, direct edit mode (works even after
// Turnus.startDate without emailing), paper handover, reopen dialog, encrypted attachments, and read-only
// registration-form healthNote when present.
export function HealthRecordSection({ organisationId, detail, canWrite }: HealthRecordSectionProps) {
  const { t } = useTranslation('health');
  const { t: tCommon } = useTranslation();
  const [isEditing, setEditing] = useState(false);
  const [isReopenOpen, setReopenOpen] = useState(false);
  const [attachmentLabel, setAttachmentLabel] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [reopenError, setReopenError] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState(false);
  const labelInputId = useId();

  const participantId = detail.participant.id;
  const turnusId = detail.turnus.id;
  const saveMutation = useSaveAdminHealthRecordMutation(organisationId, turnusId, participantId);
  const onPaperMutation = useMarkHealthRecordOnPaperMutation(organisationId, turnusId, participantId);
  const reopenMutation = useReopenHealthRecordMutation(organisationId, turnusId, participantId);
  const attachmentMutations = useAdminHealthAttachmentMutations(organisationId, turnusId, participantId);

  const { record } = detail;

  function formatFieldValue(field: FormField, value: AnswerValue | undefined): string | null {
    if (value === undefined || value === null || value === '') {
      return null;
    }

    if (typeof value === 'boolean') {
      return value ? t('record.yes') : t('record.no');
    }

    const option = chosenOption(field, value);

    if (option !== null) {
      if (option.label !== null) {
        return option.label;
      }

      if (option.labelKey !== null) {
        return tCommon(option.labelKey, { defaultValue: option.value });
      }
    }

    if (Array.isArray(value)) {
      if (value.length === 0) {
        return null;
      }

      if (field.tier === 'custom' && 'options' in field.field && Array.isArray(field.field.options)) {
        const optionMap = new Map(field.field.options.map((opt) => [opt.id, opt.label]));

        return value.map((id) => optionMap.get(id) ?? id).join(', ');
      }

      return value.join(', ');
    }

    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return czechDate(value);
    }

    return String(value);
  }

  function fieldLabel(field: FormField): string {
    return field.tier === 'custom' ? field.field.label : tCommon(field.labelKey, { defaultValue: field.key });
  }

  async function handleMarkOnPaper() {
    if (record === null) {
      return;
    }

    setActionError(null);
    setSavedBanner(false);

    try {
      await onPaperMutation.mutateAsync({ version: record.version });
    } catch (error) {
      setActionError(t(`record.failure.${healthFailureKeyOf(error)}`));
    }
  }

  async function handleReopen(note: string | null) {
    if (record === null) {
      return;
    }

    setReopenError(null);

    try {
      await reopenMutation.mutateAsync({ version: record.version, note });
      setReopenOpen(false);
    } catch (error) {
      setReopenError(t(`record.failure.${healthFailureKeyOf(error)}`));
    }
  }

  async function handleUploadAttachment(file: File) {
    setActionError(null);

    try {
      await attachmentMutations.upload.mutateAsync({
        file,
        body: attachmentLabel.trim() === '' ? {} : { label: attachmentLabel.trim() },
      });
      setAttachmentLabel('');
    } catch (error) {
      setActionError(t(`record.failure.${healthFailureKeyOf(error)}`));
    }
  }

  async function handleRemoveAttachment(attachmentId: string) {
    setActionError(null);

    try {
      await attachmentMutations.remove.mutateAsync(attachmentId);
    } catch (error) {
      setActionError(t(`record.failure.${healthFailureKeyOf(error)}`));
    }
  }

  const statusKey = record === null ? null : statusKeyOf(record.status, record.source);
  const statusVariant =
    statusKey === 'filled' || statusKey === 'paper' ? 'success' : statusKey === 'in_progress' ? 'warning' : 'neutral';

  const groups = record === null ? null : groupAdminHealthFields(record.definition);
  const readSections =
    record === null || groups === null
      ? []
      : [
          { key: 'insurerAndGp', title: t('record.sections.insurerAndGp'), fields: groups.insurerAndGp },
          {
            key: 'alertsAndAllergies',
            title: t('record.sections.alertsAndAllergies'),
            fields: groups.alertsAndAllergies,
          },
          { key: 'healthAndNotes', title: t('record.sections.healthAndNotes'), fields: groups.healthAndNotes },
          { key: 'custom', title: t('record.sections.custom'), fields: groups.custom },
        ]
          .map((section) => ({
            ...section,
            rows: section.fields.flatMap((field) => {
              const formatted = formatFieldValue(field, record.answers[field.key]);

              return formatted === null ? [] : [{ key: field.key, label: fieldLabel(field), value: formatted }];
            }),
          }))
          .filter((section) => section.rows.length > 0);

  return (
    <Card className="gap-4">
      <CardHeader className="flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <HeartPulseIcon aria-hidden="true" className="size-5 text-brand-text" />
            <CardTitle>{t('record.title')}</CardTitle>
            {statusKey === null ? null : <Badge variant={statusVariant}>{t(`statuses.${statusKey}`)}</Badge>}
          </div>
          {record === null ? (
            <CardDescription>{t('record.notPublished')}</CardDescription>
          ) : (
            <CardDescription>
              {[
                t('record.subtitle', { version: record.formVersion }),
                record.completedAt !== null
                  ? t('record.completedAt', { date: czechDateTime(record.completedAt) })
                  : detail.completeByDate !== null
                    ? t('record.completeBy', { date: czechDate(detail.completeByDate) })
                    : null,
                record.updatedAt !== null ? t('record.updatedAt', { date: czechDateTime(record.updatedAt) }) : null,
              ]
                .filter((part): part is string => part !== null)
                .join(' · ')}
            </CardDescription>
          )}
        </div>

        {canWrite && record !== null && !isEditing ? (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="default"
              size="sm"
              onClick={() => {
                setActionError(null);
                setSavedBanner(false);
                setEditing(true);
              }}
            >
              <PencilIcon aria-hidden="true" className="size-4" />
              {record.status === 'not_done' ? t('record.actions.fill') : t('record.actions.edit')}
            </Button>
            {record.source === 'paper' ? null : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={onPaperMutation.isPending}
                onClick={() => void handleMarkOnPaper()}
              >
                <FileTextIcon aria-hidden="true" className="size-4" />
                {onPaperMutation.isPending ? t('record.actions.markingOnPaper') : t('record.actions.markOnPaper')}
              </Button>
            )}
            {record.status === 'filled' ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setReopenError(null);
                  setReopenOpen(true);
                }}
              >
                <RotateCcwIcon aria-hidden="true" className="size-4" />
                {t('record.actions.reopen')}
              </Button>
            ) : null}
          </div>
        ) : null}
      </CardHeader>

      {actionError === null ? null : (
        <Alert variant="danger" role="alert">
          {actionError}
        </Alert>
      )}

      {savedBanner ? (
        <Alert variant="success">
          <output>{t('record.editor.saved')}</output>
        </Alert>
      ) : null}

      {record !== null && record.source === 'paper' ? <Alert variant="info">{t('record.paperNotice')}</Alert> : null}

      {canWrite && record !== null && detail.turnusStarted ? (
        <Alert variant="info">{t('record.afterStartNotice')}</Alert>
      ) : null}

      {record !== null && isEditing ? (
        <AdminHealthRecordEditor
          record={record}
          isSaving={saveMutation.isPending}
          onCancel={() => setEditing(false)}
          onSave={async (input) => {
            await saveMutation.mutateAsync(input);
            setEditing(false);
            setSavedBanner(true);
          }}
        />
      ) : record === null ? null : (
        <div className="flex flex-col gap-4">
          {readSections.length === 0 && record.medications.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('record.empty')}</p>
          ) : (
            readSections.map((section) => (
              <div
                key={section.key}
                className="flex flex-col gap-2 border-t border-border-subtle pt-3 first:border-t-0 first:pt-0"
              >
                <h3 className="text-sm font-bold text-muted-foreground">{section.title}</h3>
                <DescriptionList className="sm:grid-cols-2">
                  {section.rows.map((row) => (
                    <DescriptionItem key={row.key} label={row.label}>
                      <span className="whitespace-pre-wrap">{row.value}</span>
                    </DescriptionItem>
                  ))}
                </DescriptionList>
              </div>
            ))
          )}

          {record.definition.medications === 'off' ? null : (
            <div className="flex flex-col gap-2 border-t border-border-subtle pt-3">
              <h3 className="text-sm font-bold text-muted-foreground">{t('record.sections.medications')}</h3>
              {record.medications.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t('record.medications.empty')}</p>
              ) : (
                <ul className="flex flex-col gap-1.5 text-sm">
                  {record.medications.map((med, index) => (
                    <li key={`${med.name}-${index}`} className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{med.name}</span>
                      <span>{t('record.medications.dosageLine', { dosage: med.dosage })}</span>
                      {med.purpose === null || med.purpose === '' ? null : (
                        <span className="text-muted-foreground">
                          {t('record.medications.purposeLine', { purpose: med.purpose })}
                        </span>
                      )}
                      {med.selfAdminister ? (
                        <Badge variant="neutral">{t('record.medications.selfAdministerBadge')}</Badge>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {record.definition.attachments === 'off' ? null : (
            <div className="flex flex-col gap-3 border-t border-border-subtle pt-3">
              <h3 className="text-sm font-bold text-muted-foreground">{t('record.sections.attachments')}</h3>
              {record.attachments.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t('record.attachments.empty')}</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {record.attachments.map((attachment) => (
                    <li
                      key={attachment.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border-subtle bg-muted/40 px-3.5 py-2.5 text-sm"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <PaperclipIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                        <div className="flex min-w-0 flex-col">
                          <span className="truncate font-semibold">{attachment.fileName}</span>
                          {attachment.label === null ? null : (
                            <span className="text-xs text-muted-foreground">{attachment.label}</span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <a
                          href={attachment.download.url}
                          target="_blank"
                          rel="noreferrer"
                          className={buttonVariants({ variant: 'outline', size: 'sm' })}
                        >
                          {t('record.attachments.download')}
                        </a>
                        {canWrite ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={t('record.attachments.remove')}
                            disabled={attachmentMutations.remove.isPending}
                            onClick={() => void handleRemoveAttachment(attachment.id)}
                          >
                            <Trash2Icon aria-hidden="true" className="size-4" />
                          </Button>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              {canWrite ? (
                record.attachments.length >= HEALTH_ATTACHMENT_MAX_COUNT ? (
                  <p className="text-xs text-muted-foreground">
                    {t('record.attachments.limitReached', { max: HEALTH_ATTACHMENT_MAX_COUNT })}
                  </p>
                ) : (
                  <div className="flex flex-col gap-2 rounded-2xl border border-border-subtle bg-muted/20 p-3">
                    <div className="flex flex-wrap items-end gap-2">
                      <Field className="min-w-48 flex-1">
                        <FieldLabel htmlFor={labelInputId}>{t('record.attachments.label')}</FieldLabel>
                        <Input
                          id={labelInputId}
                          value={attachmentLabel}
                          maxLength={HEALTH_ATTACHMENT_LABEL_MAX}
                          placeholder={t('record.attachments.labelPlaceholder')}
                          onChange={(event) => setAttachmentLabel(event.target.value)}
                        />
                      </Field>
                      <FileButton
                        accept={ATTACHMENT_ACCEPT}
                        label={
                          attachmentMutations.upload.isPending
                            ? t('record.attachments.uploading')
                            : t('record.attachments.upload')
                        }
                        disabled={attachmentMutations.upload.isPending}
                        onFile={(file) => void handleUploadAttachment(file)}
                      />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {t('record.attachments.hint', { max: HEALTH_ATTACHMENT_MAX_COUNT })}
                    </p>
                  </div>
                )
              ) : null}
            </div>
          )}
        </div>
      )}

      {detail.registrationHealthNote === null && detail.registrationHealthAnswers.length === 0 ? null : (
        <div className="flex flex-col gap-2 rounded-2xl border border-warning-foreground/20 bg-warning p-4 text-sm text-warning-foreground">
          <h3 className="font-bold">{t('record.registrationNote.title')}</h3>
          {detail.registrationHealthNote === null ? null : (
            <p className="whitespace-pre-wrap">
              {t('record.registrationNote.itemLine', {
                label: t('record.registrationNote.healthNote'),
                value: detail.registrationHealthNote,
              })}
            </p>
          )}
          {detail.registrationHealthAnswers.map((answer) => {
            const label =
              answer.label ??
              (answer.labelKey === null ? answer.key : tCommon(answer.labelKey, { defaultValue: answer.key }));
            const value =
              typeof answer.value === 'boolean'
                ? answer.value
                  ? t('record.yes')
                  : t('record.no')
                : Array.isArray(answer.value)
                  ? answer.value.join(', ')
                  : String(answer.value ?? '');

            return (
              <p key={answer.key} className="whitespace-pre-wrap">
                {t('record.registrationNote.itemLine', { label, value })}
              </p>
            );
          })}
        </div>
      )}

      <ReopenHealthRecordDialog
        open={isReopenOpen}
        onOpenChange={setReopenOpen}
        emailEnabled={detail.reopenEmailEnabled}
        isPending={reopenMutation.isPending}
        errorText={reopenError}
        onConfirm={(note) => void handleReopen(note)}
      />
    </Card>
  );
}
