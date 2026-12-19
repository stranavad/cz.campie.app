import { Link } from '@tanstack/react-router';
import {
  AlertTriangleIcon,
  BugIcon,
  ClipboardListIcon,
  ClipboardPlusIcon,
  PhoneIcon,
  PillIcon,
  ShieldAlertIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { AdminParticipantHealthRecordDetail } from '@repo/schema/health';
import { czechDate } from '@repo/schema/shared';

import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DescriptionItem, DescriptionList } from '@/components/ui/description-list';
import {
  extractHealthAllergies,
  isKnownInsurerCode,
  nonEmptyText,
} from '@/features/health/helpers/health-triage.helper';
import { cn } from '@/lib/utils';

interface EmergencyHeaderCardProps {
  detail: AdminParticipantHealthRecordDetail;
  canReadRegistrations: boolean;
  onNewIncident?: () => void;
  onNewTick?: () => void;
}

// Emergency 155 header card on the clinical detail view: birthNumber, insurer, EpiPen alert (always shown
// whenever hasEpipen === true even when cave text is empty), CAVE, allergies, regular meds, one-tap tel:
// Guardian phone buttons, and optional quick Camp health log actions for this Participant.
export function EmergencyHeaderCard({
  detail,
  canReadRegistrations,
  onNewIncident,
  onNewTick,
}: EmergencyHeaderCardProps) {
  const { t } = useTranslation('health');
  const { t: tCommon } = useTranslation();
  const { participant, record } = detail;
  const answers = record?.answers ?? {};
  const hasEpipen = record?.flags.hasEpipen === true;
  const caveText = nonEmptyText(answers.cave);
  const allergies = extractHealthAllergies(record?.answers);
  const medications = record?.medications ?? [];
  const insurerDisplay =
    participant.insurer === null
      ? t('emergency.notProvided')
      : isKnownInsurerCode(participant.insurer)
        ? tCommon(`health.standard.insurer.options.${participant.insurer}`, { defaultValue: participant.insurer })
        : participant.insurer;
  const hasCriticalAlert = hasEpipen || caveText !== null;

  return (
    <Card className={cn('gap-4', hasCriticalAlert ? 'border-destructive/50' : undefined)}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-xs font-bold tracking-wide text-destructive uppercase">{t('emergency.eyebrow')}</span>
          <h2 className="text-heading break-words">
            {participant.lastName} {participant.firstName}
          </h2>
          {participant.ageOnStart === null ? null : (
            <span className="text-sm text-muted-foreground">
              {t('age', { count: participant.ageOnStart })}
              {participant.oddil === null ? '' : ` · ${participant.oddil}`}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {hasEpipen ? (
            <Badge variant="danger">
              <ShieldAlertIcon aria-hidden="true" className="size-3.5" />
              {t('badges.epipen')}
            </Badge>
          ) : null}
          {caveText !== null ? (
            <Badge variant="danger">
              <AlertTriangleIcon aria-hidden="true" className="size-3.5" />
              {t('badges.cave')}
            </Badge>
          ) : null}
          {onNewIncident !== undefined ? (
            <Button type="button" size="sm" onClick={onNewIncident}>
              <ClipboardPlusIcon aria-hidden="true" className="size-4" />
              {t('log.actions.newIncident')}
            </Button>
          ) : null}
          {onNewTick !== undefined ? (
            <Button type="button" variant="outline" size="sm" onClick={onNewTick}>
              <BugIcon aria-hidden="true" className="size-4" />
              {t('log.actions.newTick')}
            </Button>
          ) : null}
          {canReadRegistrations ? (
            <Link
              to="/platform/prihlasky/$registrationId"
              params={{ registrationId: participant.registrationId }}
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              <ClipboardListIcon aria-hidden="true" className="size-4" />
              {t('emergency.openRegistration')}
            </Link>
          ) : null}
        </div>
      </div>

      {/* Critical fix vs Domino: EpiPen alert ALWAYS renders when hasEpipen === true, independent of cave text. */}
      {hasEpipen ? (
        <Alert variant="danger" role="alert" className="flex items-start gap-3">
          <ShieldAlertIcon aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div className="flex min-w-0 flex-col gap-0.5">
            <strong className="font-bold">{t('emergency.epipenTitle')}</strong>
            <span className="text-sm">{t('emergency.epipenDescription')}</span>
          </div>
        </Alert>
      ) : null}

      {caveText === null ? null : (
        <Alert variant="danger" role="alert" className="flex items-start gap-3">
          <AlertTriangleIcon aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div className="flex min-w-0 flex-col gap-1">
            <strong className="font-bold">{t('emergency.caveTitle')}</strong>
            <p className="text-sm whitespace-pre-wrap">{caveText}</p>
          </div>
        </Alert>
      )}

      <DescriptionList className="sm:grid-cols-3">
        <DescriptionItem label={t('emergency.birthNumber')}>
          <span className="font-mono font-semibold">{participant.birthNumber ?? t('emergency.notProvided')}</span>
        </DescriptionItem>
        <DescriptionItem label={t('emergency.insurer')}>{insurerDisplay}</DescriptionItem>
        <DescriptionItem label={t('emergency.birthDate')}>
          {participant.birthDate === null ? t('emergency.notProvided') : czechDate(participant.birthDate)}
        </DescriptionItem>
      </DescriptionList>

      {allergies.length === 0 ? null : (
        <div className="flex flex-col gap-1.5 rounded-2xl border border-warning-foreground/20 bg-warning p-3.5 text-sm text-warning-foreground">
          <strong className="font-bold">{t('emergency.allergiesTitle')}</strong>
          <ul className="flex flex-col gap-1">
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

      {medications.length === 0 ? null : (
        <div className="flex flex-col gap-1.5 rounded-2xl border border-border-subtle bg-muted p-3.5 text-sm">
          <div className="flex items-center gap-1.5 font-bold">
            <PillIcon aria-hidden="true" className="size-4 shrink-0 text-brand-text" />
            <span>{t('emergency.medicationsTitle')}</span>
          </div>
          <ul className="flex flex-col gap-1">
            {medications.map((med, index) => (
              <li key={`${med.name}-${index}`} className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold">
                  {t('emergency.medicationSummary', { name: med.name, dosage: med.dosage })}
                </span>
                {med.purpose === null || med.purpose === '' ? null : (
                  <span className="text-muted-foreground">
                    {t('emergency.medicationPurpose', { purpose: med.purpose })}
                  </span>
                )}
                {med.selfAdminister ? (
                  <span className="text-muted-foreground">{t('emergency.medicationSelfAdminister')}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-col gap-2 border-t border-border-subtle pt-3">
        <span className="text-xs font-semibold text-muted-foreground uppercase">{t('emergency.guardiansTitle')}</span>
        <div className="flex flex-wrap gap-2">
          {participant.guardians.map((guardian, index) =>
            guardian.phone === null || guardian.phone.trim() === '' ? (
              <span
                key={`${guardian.name}-${index}`}
                className="inline-flex min-h-11 items-center rounded-full border border-border bg-muted px-4 text-sm text-muted-foreground"
              >
                {t('emergency.noGuardianPhone', { name: guardian.name })}
              </span>
            ) : (
              <a
                key={`${guardian.name}-${index}`}
                href={`tel:${guardian.phone.replaceAll(/\s+/g, '')}`}
                aria-label={t('emergency.callGuardian', { name: guardian.name, phone: guardian.phone })}
                className={buttonVariants({
                  variant: 'default',
                  size: 'default',
                  className: 'h-auto min-h-11 max-w-full py-2 text-left whitespace-normal',
                })}
              >
                <PhoneIcon aria-hidden="true" className="size-4" />
                <span>{t('emergency.guardianPhoneButton', { name: guardian.name, phone: guardian.phone })}</span>
              </a>
            ),
          )}
        </div>
      </div>
    </Card>
  );
}
