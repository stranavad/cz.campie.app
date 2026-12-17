import { PhoneIcon, ShieldCheckIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { healthFormFields, type GuardianParticipantHealthRecord } from '@repo/schema/health';

import { Alert } from '@/components/ui/alert';
import { buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DescriptionItem, DescriptionList } from '@/components/ui/description-list';
import { useAnswerText, useFieldLabel } from '@/core/registration-form';
import { HealthRecordAttachments } from '@/features/portal/components/health-record/health-record-attachments';

interface HealthRecordReadonlyProps {
  registrationId: string;
  contactPhone: string | null;
  record: GuardianParticipantHealthRecord;
}

// Read-only view shown once Turnus.startDate 00:00 Europe/Prague arrives or when handed in on paper, with a
// calm reassurance banner and one-tap Camp contact phone.
export function HealthRecordReadonly({ registrationId, contactPhone, record }: HealthRecordReadonlyProps) {
  const { t } = useTranslation('portal');
  const labelOf = useFieldLabel();
  const answerTextOf = useAnswerText();
  const isPaper = record.lockReason === 'paper';
  const rows = healthFormFields(record.definition).flatMap((field) => {
    const text = answerTextOf(field, record.answers[field.key]);

    return text === null ? [] : [{ key: field.key, label: labelOf(field), value: text }];
  });

  const hasMedicationsCard = record.definition.medications !== 'off' || record.medications.length > 0;
  const hasAttachmentsCard = record.definition.attachments !== 'off' || record.attachments.length > 0;
  const hasSideRail = hasMedicationsCard || hasAttachmentsCard;

  return (
    <div className="flex flex-col gap-4">
      <Alert variant="info" className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5">
          <ShieldCheckIcon aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div className="flex flex-col gap-1">
            <p className="font-bold">
              {isPaper ? t('healthRecord.lockedPaperTitle') : t('healthRecord.lockedTurnusTitle')}
            </p>
            <p className="text-sm">{isPaper ? t('healthRecord.lockedPaper') : t('healthRecord.lockedTurnus')}</p>
          </div>
        </div>
        {contactPhone === null ? null : (
          <div className="shrink-0">
            <a href={`tel:${contactPhone}`} className={buttonVariants({ variant: 'brand', size: 'sm' })}>
              <PhoneIcon aria-hidden="true" />
              {t('healthRecord.callCampPhone', { phone: contactPhone })}
            </a>
          </div>
        )}
      </Alert>

      <div
        className={
          hasSideRail
            ? 'grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,24rem)] lg:gap-6'
            : 'max-w-3xl'
        }
      >
        <Card className="flex min-w-0 flex-col gap-3 p-4.5 sm:p-5">
          <h2 className="text-heading">{t('healthRecord.title')}</h2>
          {rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('healthRecord.readonly.emptyAnswers')}</p>
          ) : (
            <DescriptionList>
              {rows.map((row) => (
                <DescriptionItem key={row.key} label={row.label}>
                  {row.value}
                </DescriptionItem>
              ))}
            </DescriptionList>
          )}
        </Card>

        {hasSideRail ? (
          <aside className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-6">
            {hasMedicationsCard ? (
              <Card className="flex flex-col gap-3 p-4.5 sm:p-5">
                <h2 className="text-heading">{t('healthRecord.sections.medications')}</h2>
                {record.medications.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t('healthRecord.readonly.noMedications')}</p>
                ) : (
                  <ul className="flex flex-col gap-2.5">
                    {record.medications.map((medication, index) => (
                      <li
                        key={`${medication.name}-${index}`}
                        className="flex flex-col gap-0.5 rounded-2xl border border-border-subtle bg-muted/40 px-3.5 py-2.5"
                      >
                        <span className="font-semibold">
                          {t('healthRecord.readonly.medicationSummary', {
                            name: medication.name,
                            dosage: medication.dosage,
                          })}
                        </span>
                        {medication.purpose === null ? null : (
                          <span className="text-sm text-muted-foreground">{medication.purpose}</span>
                        )}
                        <span className="text-xs text-muted-foreground">
                          {medication.selfAdminister
                            ? t('healthRecord.medications.selfAdminister')
                            : t('healthRecord.medications.medicsAdminister')}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            ) : null}

            <HealthRecordAttachments
              registrationId={registrationId}
              participantId={record.participantId}
              state={record.definition.attachments}
              attachments={record.attachments}
              readOnly
            />
          </aside>
        ) : null}
      </div>
    </div>
  );
}
