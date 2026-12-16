import { HeartPulseIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { isGuardianFieldKey } from '@repo/schema/camps';
import type { RegistrationDetail } from '@repo/schema/registrations';

import { Card, CardTitle } from '@/components/ui/card';
import { DescriptionItem, DescriptionList } from '@/components/ui/description-list';
import { useRemoveGuardianMutation } from '@/features/participants/api/participants.queries';
import { AccessEmailEntry } from '@/features/participants/components/access-email-entry';
import { AccessEmailForm } from '@/features/participants/components/access-email-form';
import { ConfirmRemoveDialog } from '@/features/participants/components/confirm-remove-dialog';
import { useAnswerText } from '@/features/participants/components/registration-detail/use-answer-text.hook';
import { UndeliverableBadge } from '@/features/participants/components/undeliverable-badge';

interface GuardiansCardProps {
  organisationId: string;
  registrationId: string;
  detail: RegistrationDetail;
  canWrite: boolean;
}

// The guardians and how to reach them, the other addresses with portal access, the answers about the
// guardians (their address), and the other answers given for the whole Registration.
export function GuardiansCard({ organisationId, registrationId, detail, canWrite }: GuardiansCardProps) {
  const { t } = useTranslation('participants');
  const { answerText, answerLabel } = useAnswerText();
  const removeGuardian = useRemoveGuardianMutation(organisationId, registrationId);
  // Registrations write; a Registration keeps at least one guardian.
  const canRemove = canWrite && detail.guardians.length > 1;
  const guardianAnswers = detail.registrationAnswers.filter(({ key, health }) => !health && isGuardianFieldKey(key));
  const otherAnswers = detail.registrationAnswers.filter(({ key, health }) => !health && !isGuardianFieldKey(key));
  const healthAnswers = detail.registrationAnswers.filter(({ health }) => health);
  const answerList = (rows: typeof otherAnswers, className?: string) =>
    rows.length === 0 ? null : (
      <DescriptionList className={className}>
        {rows.map((row) => (
          <DescriptionItem key={row.key} label={answerLabel(row)}>
            {answerText(row)}
          </DescriptionItem>
        ))}
      </DescriptionList>
    );

  return (
    <Card>
      <CardTitle>{t('detail.guardians')}</CardTitle>
      <ul className="grid gap-4 sm:grid-cols-[repeat(auto-fit,minmax(13rem,1fr))]">
        {detail.guardians.map((guardian) => (
          <li key={guardian.position} className="flex min-w-0 flex-col gap-0.5">
            <span className="font-semibold">
              {t('detail.guardianName', { first: guardian.firstName, last: guardian.lastName })}
            </span>
            <a href={`mailto:${guardian.email}`} className="break-all text-muted-foreground hover:underline">
              {guardian.email}
            </a>
            {guardian.phone === null ? null : (
              <a href={`tel:${guardian.phone}`} className="text-muted-foreground hover:underline">
                {guardian.phone}
              </a>
            )}
            {guardian.undeliverable ? (
              <UndeliverableBadge
                organisationId={organisationId}
                registrationId={registrationId}
                email={guardian.email}
                canClear={canWrite}
              />
            ) : null}
            {canRemove ? (
              <ConfirmRemoveDialog
                label={t('controls.removeGuardian')}
                title={t('controls.removeGuardianTitle')}
                description={t('controls.removeGuardianNote', {
                  name: t('detail.guardianName', { first: guardian.firstName, last: guardian.lastName }),
                  email: guardian.email,
                })}
                isPending={removeGuardian.isPending}
                isError={removeGuardian.isError}
                onConfirm={() => removeGuardian.mutate(guardian.position)}
              />
            ) : null}
          </li>
        ))}
        {detail.accessEmails.map((access) => (
          <AccessEmailEntry
            key={access.id}
            organisationId={organisationId}
            registrationId={registrationId}
            access={access}
            canWrite={canWrite}
          />
        ))}
      </ul>
      {answerList(guardianAnswers)}
      {canWrite ? <AccessEmailForm organisationId={organisationId} registrationId={registrationId} /> : null}
      {answerList(otherAnswers, 'border-t border-border-subtle pt-4')}
      {healthAnswers.length === 0 ? null : (
        <div className="flex flex-col gap-3 rounded-2xl border border-warning-foreground/25 bg-warning p-4 text-warning-foreground">
          <div className="flex items-center gap-2 text-sm font-bold">
            <HeartPulseIcon aria-hidden="true" className="size-4 shrink-0" />
            <span>{t('detail.registrationHealth.title')}</span>
          </div>
          <p className="text-xs opacity-90">{t('detail.registrationHealth.hint')}</p>
          {answerList(healthAnswers, 'sm:grid-cols-2')}
        </div>
      )}
    </Card>
  );
}
