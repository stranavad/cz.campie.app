import {
  AlertTriangleIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  PhoneIcon,
  PillIcon,
  RefreshCwIcon,
  ShieldAlertIcon,
} from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { TurnusHealthRecordItem } from '@repo/schema/health';
import { czechDate } from '@repo/schema/shared';

import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { DescriptionItem, DescriptionList } from '@/components/ui/description-list';
import { Skeleton } from '@/components/ui/skeleton';
import { useAdminParticipantHealthRecordQuery } from '@/features/health/api/health.queries';
import {
  extractHealthAllergies,
  formatHealthAnswer,
  groupAdminHealthFields,
  isKnownInsurerCode,
  nonEmptyText,
} from '@/features/health/helpers/health-triage.helper';

interface ClinicalSafetyHeaderProps {
  organisationId: string;
  participantId: string;
  summary: TurnusHealthRecordItem | null;
}

// Pinned clinical safety header inside the Health incident and Tick composers (US 180): red CAVE + EpiPen
// banner (always shown when hasEpipen === true even if cave is empty), amber Allergies + Regular meds
// summary, one-tap tel: Guardian phone buttons, and an expandable drawer to the full Health record.
export function ClinicalSafetyHeader({ organisationId, participantId, summary }: ClinicalSafetyHeaderProps) {
  const { t } = useTranslation('health');
  const { t: tCommon } = useTranslation();
  const [expanded, setExpanded] = useState(false);

  const detailQuery = useAdminParticipantHealthRecordQuery(organisationId, participantId, true);
  const detail = detailQuery.data;

  const hasEpipen = detail?.record?.flags.hasEpipen ?? summary?.flags.hasEpipen ?? false;
  const caveText = nonEmptyText(detail?.record?.answers.cave);
  const hasCaveFlag = detail?.record?.flags.hasCave ?? summary?.flags.hasCave ?? false;
  const allergies = extractHealthAllergies(detail?.record?.answers);
  const medications = detail?.record?.medications ?? [];
  const dietText = nonEmptyText(detail?.record?.answers.dietRestrictions);
  const registrationHealthNote = detail?.registrationHealthNote ?? null;
  const guardians = detail?.participant.guardians ?? summary?.guardians ?? [];
  const hasAllergiesFlag = summary?.flags.hasAllergies === true;
  const hasMedsFlag = summary?.flags.hasMedications === true;
  const hasDietFlag = summary?.flags.hasDiet === true;
  const hasSummaryAmberFlags = hasAllergiesFlag || hasMedsFlag || hasDietFlag;
  const hasDetailedAmberInfo =
    allergies.length > 0 || medications.length > 0 || dietText !== null || registrationHealthNote !== null;
  const showAmberBox = hasDetailedAmberInfo || ((detailQuery.isPending || detailQuery.isError) && hasSummaryAmberFlags);

  const recordState: 'none' | 'paper' | 'in_progress' | 'digital_filled' | null =
    detail === undefined
      ? null
      : detail.record === null || detail.record.status === 'not_done'
        ? 'none'
        : detail.record.source === 'paper'
          ? 'paper'
          : detail.record.status === 'in_progress'
            ? 'in_progress'
            : 'digital_filled';
  const showAllClear =
    recordState === 'digital_filled' &&
    !detailQuery.isError &&
    !hasEpipen &&
    caveText === null &&
    !hasDetailedAmberInfo;

  const fullRows =
    detail?.record === undefined || detail.record === null
      ? []
      : (() => {
          const groups = groupAdminHealthFields(detail.record.definition);
          const allFields = [
            ...groups.insurerAndGp,
            ...groups.alertsAndAllergies,
            ...groups.healthAndNotes,
            ...groups.custom,
          ];

          return allFields.flatMap((field) => {
            const formatted = formatHealthAnswer(field, detail.record?.answers[field.key], {
              yes: t('record.yes'),
              no: t('record.no'),
              translateCommon: (key, defaultValue) => tCommon(key, { defaultValue }),
            });

            if (formatted === null) {
              return [];
            }

            const label =
              field.tier === 'custom' ? field.field.label : tCommon(field.labelKey, { defaultValue: field.key });

            return [{ key: field.key, label, value: formatted }];
          });
        })();

  const insurerDisplay =
    detail?.participant.insurer === null || detail?.participant.insurer === undefined
      ? t('emergency.notProvided')
      : isKnownInsurerCode(detail.participant.insurer)
        ? tCommon(`health.standard.insurer.options.${detail.participant.insurer}`, {
            defaultValue: detail.participant.insurer,
          })
        : detail.participant.insurer;

  return (
    <div className="flex flex-col gap-2.5 rounded-2xl border border-border bg-background p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold tracking-wide text-muted-foreground uppercase">
          {t('log.safetyHeader.title')}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
        >
          {expanded ? t('log.safetyHeader.hideFullRecord') : t('log.safetyHeader.showFullRecord')}
          {expanded ? (
            <ChevronUpIcon aria-hidden="true" className="size-4" />
          ) : (
            <ChevronDownIcon aria-hidden="true" className="size-4" />
          )}
        </Button>
      </div>

      {/* EpiPen banner ALWAYS renders when hasEpipen === true, even if cave text is empty. */}
      {hasEpipen ? (
        <Alert variant="danger" role="alert" className="flex items-start gap-2.5 p-3">
          <ShieldAlertIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <div className="flex min-w-0 flex-col gap-0.5 text-sm">
            <strong className="font-bold">{t('emergency.epipenTitle')}</strong>
            <span>{t('emergency.epipenDescription')}</span>
          </div>
        </Alert>
      ) : null}

      {caveText !== null ? (
        <Alert variant="danger" role="alert" className="flex items-start gap-2.5 p-3">
          <AlertTriangleIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <div className="flex min-w-0 flex-col gap-0.5 text-sm">
            <strong className="font-bold">{t('emergency.caveTitle')}</strong>
            <p className="whitespace-pre-wrap">{caveText}</p>
          </div>
        </Alert>
      ) : hasCaveFlag && detailQuery.isPending ? (
        <Skeleton className="h-12 w-full rounded-xl" />
      ) : hasCaveFlag && detailQuery.isError ? (
        <Alert variant="danger" role="alert" className="flex items-start gap-2.5 p-3">
          <AlertTriangleIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <div className="flex min-w-0 flex-col gap-0.5 text-sm">
            <strong className="font-bold">{t('emergency.caveTitle')}</strong>
            <span>{t('log.safetyHeader.caveSummaryOnly')}</span>
          </div>
        </Alert>
      ) : null}

      {detailQuery.isError ? (
        <Alert variant="danger" role="alert" className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
          <span>{t('log.safetyHeader.loadError')}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={detailQuery.isFetching}
            onClick={() => void detailQuery.refetch()}
          >
            <RefreshCwIcon aria-hidden="true" className="size-3.5" />
            {t('log.retry')}
          </Button>
        </Alert>
      ) : null}

      {showAmberBox ? (
        <div className="flex flex-col gap-1.5 rounded-xl border border-warning-foreground/20 bg-warning p-3 text-sm text-warning-foreground">
          {detailQuery.isPending ? (
            <Skeleton className="h-8 w-full rounded-lg" />
          ) : detailQuery.isError ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <strong className="font-bold">{t('log.safetyHeader.summaryFlagsTitle')}</strong>
              {hasAllergiesFlag ? <Badge variant="warning">{t('badges.allergies')}</Badge> : null}
              {hasDietFlag ? <Badge variant="warning">{t('badges.diet')}</Badge> : null}
              {hasMedsFlag ? <Badge variant="warning">{t('badges.medications')}</Badge> : null}
            </div>
          ) : (
            <>
              {allergies.length === 0 ? null : (
                <div className="flex flex-col gap-0.5">
                  <strong className="font-bold">{t('emergency.allergiesTitle')}</strong>
                  <ul className="flex flex-col gap-0.5">
                    {allergies.map((entry) => (
                      <li key={entry.kind} className="whitespace-pre-wrap">
                        {t('emergency.allergyLine', {
                          kind: t(`emergency.allergiesKinds.${entry.kind}`),
                          value: entry.value,
                        })}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {dietText === null ? null : (
                <p className="whitespace-pre-wrap">{t('log.safetyHeader.dietLine', { value: dietText })}</p>
              )}

              {medications.length === 0 ? null : (
                <div className="flex flex-col gap-0.5">
                  <div className="flex items-center gap-1.5 font-bold">
                    <PillIcon aria-hidden="true" className="size-3.5 shrink-0" />
                    <span>{t('emergency.medicationsTitle')}</span>
                  </div>
                  <ul className="flex flex-col gap-0.5">
                    {medications.map((med, index) => (
                      <li key={`${med.name}-${index}`}>
                        <span className="font-semibold">
                          {t('emergency.medicationSummary', { name: med.name, dosage: med.dosage })}
                        </span>
                        {med.purpose === null || med.purpose === '' ? null : (
                          <span> {t('emergency.medicationPurpose', { purpose: med.purpose })}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {registrationHealthNote === null ? null : (
                <div className="flex flex-col gap-0.5">
                  <strong className="font-bold">{t('record.registrationNote.healthNote')}</strong>
                  <p className="whitespace-pre-wrap">{registrationHealthNote}</p>
                </div>
              )}
            </>
          )}
        </div>
      ) : null}

      {recordState === 'paper' ? (
        <Alert variant="info" className="p-2.5 text-xs">
          {t('log.safetyHeader.recordOnPaper')}
        </Alert>
      ) : recordState === 'in_progress' ? (
        <Alert variant="warning" className="p-2.5 text-xs">
          {t('log.safetyHeader.recordInProgress')}
        </Alert>
      ) : recordState === 'none' ? (
        <p className="text-xs text-muted-foreground">{t('log.safetyHeader.recordMissing')}</p>
      ) : showAllClear ? (
        <p className="text-xs text-muted-foreground">{t('log.safetyHeader.noAlerts')}</p>
      ) : null}

      {guardians.length === 0 ? null : (
        <div className="flex flex-wrap gap-2">
          {guardians.map((guardian, index) =>
            guardian.phone === null || guardian.phone.trim() === '' ? (
              <Badge key={`${guardian.name}-${index}`} variant="neutral">
                {t('emergency.noGuardianPhone', { name: guardian.name })}
              </Badge>
            ) : (
              <a
                key={`${guardian.name}-${index}`}
                href={`tel:${guardian.phone.replaceAll(/\s+/g, '')}`}
                aria-label={t('emergency.callGuardian', { name: guardian.name, phone: guardian.phone })}
                className={buttonVariants({ variant: 'outline', size: 'sm', className: 'min-h-11' })}
              >
                <PhoneIcon aria-hidden="true" className="size-3.5" />
                <span>{t('emergency.guardianPhoneButton', { name: guardian.name, phone: guardian.phone })}</span>
              </a>
            ),
          )}
        </div>
      )}

      {expanded ? (
        <div className="flex max-h-[40dvh] flex-col gap-3 overflow-y-auto border-t border-border-subtle pt-3 text-sm">
          {detailQuery.isPending ? (
            <Skeleton className="h-24 w-full rounded-xl" />
          ) : detailQuery.isError || detail === undefined ? (
            <Alert variant="danger" role="alert">
              {t('error')}
            </Alert>
          ) : (
            <>
              <DescriptionList className="sm:grid-cols-3">
                <DescriptionItem label={t('emergency.birthNumber')}>
                  <span className="font-mono font-semibold">
                    {detail.participant.birthNumber ?? t('emergency.notProvided')}
                  </span>
                </DescriptionItem>
                <DescriptionItem label={t('emergency.insurer')}>{insurerDisplay}</DescriptionItem>
                <DescriptionItem label={t('emergency.birthDate')}>
                  {detail.participant.birthDate === null
                    ? t('emergency.notProvided')
                    : czechDate(detail.participant.birthDate)}
                </DescriptionItem>
              </DescriptionList>

              {fullRows.length === 0 ? (
                <p className="text-xs text-muted-foreground">{t('record.empty')}</p>
              ) : (
                <DescriptionList className="sm:grid-cols-2">
                  {fullRows.map((row) => (
                    <DescriptionItem key={row.key} label={row.label}>
                      <span className="whitespace-pre-wrap">{row.value}</span>
                    </DescriptionItem>
                  ))}
                </DescriptionList>
              )}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
