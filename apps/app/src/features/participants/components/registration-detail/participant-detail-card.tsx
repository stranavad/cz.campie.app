import { Link } from '@tanstack/react-router';
import { HeartPulseIcon } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import type { InvoiceRequest, RegistrationDetail } from '@repo/schema/registrations';
import { czechDate } from '@repo/schema/shared';

import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { DescriptionItem, DescriptionList } from '@/components/ui/description-list';
import { AdminGeneratedDocumentButton } from '@/core/pdf-jobs';
import { AttendanceConfirmationSection } from '@/features/participants/components/registration-detail/attendance-confirmation-section';
import { ClaimedDiscounts } from '@/features/participants/components/registration-detail/claimed-discounts';
import { useAnswerText } from '@/features/participants/components/registration-detail/use-answer-text.hook';

interface ParticipantDetailCardProps {
  organisationId: string;
  participant: RegistrationDetail['participants'][number];
  turnusId: string;
  turnusStartDate: string;
  turnusEndDate: string;
  calculatedGuardianShareCzk: number;
  guardianSharePaid: boolean;
  invoiceRequest: InvoiceRequest | null;
  discounts: RegistrationDetail['claimedDiscounts'];
  // The child's checklist chips, shown folded too.
  checklist: ReactNode;
  // A second child starts folded, so the page opens on the first.
  folded: boolean;
  canWrite: boolean;
  canReadHealth: boolean;
  onVerify: (fieldId: string, optionId: string | null) => void;
  isVerifying: boolean;
}

// One child: who, their answers and the discounts claimed for them, with their checklist.
export function ParticipantDetailCard({
  organisationId,
  participant,
  turnusId,
  turnusStartDate,
  turnusEndDate,
  calculatedGuardianShareCzk,
  guardianSharePaid,
  invoiceRequest,
  discounts,
  checklist,
  folded,
  canReadHealth,
  ...verifying
}: ParticipantDetailCardProps) {
  const { t } = useTranslation('participants');
  const { answerText, answerLabel } = useAnswerText();
  const [isOpen, setOpen] = useState(!folded);
  const bodyId = useId();
  const name = t('name', { first: participant.firstName, last: participant.lastName });
  const plainAnswers = participant.answers.filter((row) => !row.health);
  const healthAnswers = canReadHealth ? participant.answers.filter((row) => row.health) : [];
  const healthRecord = canReadHealth ? participant.healthRecord : null;
  const hasFacts = participant.birthDate !== null || plainAnswers.length > 0;
  const hasBody = hasFacts || healthAnswers.length > 0 || discounts.length > 0;
  const healthRecordStatusKey =
    healthRecord === null
      ? null
      : healthRecord.status === 'filled' && healthRecord.source === 'paper'
        ? 'paper'
        : healthRecord.status;
  const healthRecordBadgeVariant =
    healthRecordStatusKey === 'filled' || healthRecordStatusKey === 'paper'
      ? 'success'
      : healthRecordStatusKey === 'in_progress'
        ? 'warning'
        : 'neutral';

  return (
    <Card>
      <CardHeader className="items-center">
        <Avatar name={name} className="size-11 text-sm" />
        <div className="flex min-w-0 flex-1 flex-col leading-tight">
          <h2 className="text-heading break-words">{name}</h2>
          {participant.ageOnStart === null ? null : (
            <span className="text-sm text-muted-foreground">
              {t('detail.ageLine', { age: t('age', { count: participant.ageOnStart }) })}
            </span>
          )}
        </div>
        {participant.oddil === null ? null : (
          <Badge variant="brand">{t('detail.oddil', { name: participant.oddil.name })}</Badge>
        )}
        {participant.status === 'cancelled' ? <Badge>{t('cancelled')}</Badge> : null}
        {folded && hasBody ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-expanded={isOpen}
            aria-controls={bodyId}
            onClick={() => setOpen(!isOpen)}
          >
            {t(isOpen ? 'detail.fold' : 'detail.unfold')}
          </Button>
        ) : null}
      </CardHeader>
      {healthRecord !== null && healthRecordStatusKey !== null ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border-subtle bg-muted/60 px-3.5 py-2.5 text-sm">
          <div className="flex items-center gap-2 font-semibold">
            <HeartPulseIcon aria-hidden="true" className="size-4 text-brand-text" />
            <span>{t('detail.healthRecord.label')}</span>
            <Badge variant={healthRecordBadgeVariant}>
              {t(`detail.healthRecord.statuses.${healthRecordStatusKey}`)}
            </Badge>
          </div>
          <Link
            to="/platform/zdravotnik"
            search={{ participant: participant.id, turnus: turnusId }}
            className="font-semibold text-brand-text underline-offset-4 hover:underline"
          >
            {t('detail.healthRecord.open')}
          </Link>
        </div>
      ) : null}
      {hasBody ? (
        <div id={bodyId} hidden={!isOpen} className="flex flex-col gap-4">
          {hasFacts ? (
            <DescriptionList className="sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3">
              {participant.birthDate === null ? null : (
                <DescriptionItem label={t('detail.birthDate')}>{czechDate(participant.birthDate)}</DescriptionItem>
              )}
              {plainAnswers.map((row) => (
                <DescriptionItem key={row.key} label={answerLabel(row)}>
                  {answerText(row)}
                </DescriptionItem>
              ))}
            </DescriptionList>
          ) : null}
          {healthAnswers.length === 0 ? null : (
            <div className="flex flex-col gap-3 rounded-2xl border border-warning-foreground/25 bg-warning p-4 text-warning-foreground">
              <div className="flex items-center gap-2 text-sm font-bold">
                <HeartPulseIcon aria-hidden="true" className="size-4 shrink-0" />
                <span>{t('detail.registrationHealth.title')}</span>
              </div>
              <p className="text-xs opacity-90">{t('detail.registrationHealth.hint')}</p>
              <DescriptionList className="sm:grid-cols-2">
                {healthAnswers.map((row) => (
                  <DescriptionItem key={row.key} label={answerLabel(row)}>
                    {answerText(row)}
                  </DescriptionItem>
                ))}
              </DescriptionList>
            </div>
          )}
          {discounts.length === 0 ? null : <ClaimedDiscounts discounts={discounts} {...verifying} />}
        </div>
      ) : null}
      {participant.status === 'registered' ? (
        <>
          <div className="flex flex-wrap items-center gap-2 border-t border-border-subtle pt-3">
            <span className="text-xs font-medium text-muted-foreground">{t('detail.generatedDocuments.label')}</span>
            <AdminGeneratedDocumentButton
              organisationId={organisationId}
              participantId={participant.id}
              template="posudek"
            />
            <AdminGeneratedDocumentButton
              organisationId={organisationId}
              participantId={participant.id}
              template="bezinfekcnost"
            />
          </div>
          <AttendanceConfirmationSection
            organisationId={organisationId}
            participantId={participant.id}
            participantName={name}
            turnusStartDate={turnusStartDate}
            turnusEndDate={turnusEndDate}
            calculatedGuardianShareCzk={calculatedGuardianShareCzk}
            guardianSharePaid={guardianSharePaid}
            invoiceRequest={invoiceRequest}
            confirmation={participant.attendanceConfirmation}
            canWrite={verifying.canWrite}
          />
        </>
      ) : null}
      {checklist}
    </Card>
  );
}
