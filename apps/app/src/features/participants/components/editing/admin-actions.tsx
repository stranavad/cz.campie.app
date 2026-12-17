import { useTranslation } from 'react-i18next';

import { REGISTRATION_FIELD_CATALOGUE } from '@repo/schema/camps';
import { fieldSensitivity, formFields } from '@repo/schema/form-engine';
import type { RegistrationDetail } from '@repo/schema/registrations';

import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { AnswersEditor } from '@/features/participants/components/editing/answers-editor';
import { initialAnswersOf } from '@/features/participants/components/editing/answers-editor.helper';
import { EditorTile } from '@/features/participants/components/editing/editor-tile';
import { GuardianEditor } from '@/features/participants/components/editing/guardian-editor';

interface AdminActionsProps {
  organisationId: string;
  detail: RegistrationDetail;
  // Health data is changed only with Health write, so its fields are left out of the editors without it.
  canWriteHealth: boolean;
}

// What an admin with Registrations write changes on a Registration: guardians, answers and a new child, with
// any change of price shown live before saving. Moving to another Turnus is in the header's menu.
export function AdminActions({ organisationId, detail, canWriteHealth }: AdminActionsProps) {
  const { t } = useTranslation('participants');
  const shared = {
    organisationId,
    registrationId: detail.id,
    definition: detail.latestDefinition,
    withHealth: canWriteHealth,
  };
  const hasRegistrationFields = formFields(detail.latestDefinition, REGISTRATION_FIELD_CATALOGUE, 'registration')
    .filter((field) => canWriteHealth || fieldSensitivity(field) !== 'health')
    .some((field) => field.tier !== 'core');
  const registrationInitial = initialAnswersOf(detail.registrationAnswers);
  const participantInitialOf = (participant: RegistrationDetail['participants'][number]) => ({
    firstName: participant.firstName,
    lastName: participant.lastName,
    birthDate: participant.birthDate,
    ...initialAnswersOf(participant.answers),
  });

  return (
    <Card>
      <CardHeader className="flex-col gap-1">
        <CardTitle>{t('edit.title')}</CardTitle>
        <CardDescription>{t('edit.intro')}</CardDescription>
      </CardHeader>
      {detail.guardians.map((guardian) => (
        <GuardianEditor
          key={`${guardian.position}-${guardian.email}`}
          organisationId={organisationId}
          registrationId={detail.id}
          guardian={guardian}
        />
      ))}
      {hasRegistrationFields ? (
        <EditorTile title={t('edit.registrationAnswers')}>
          <AnswersEditor
            key={`registration-${JSON.stringify(registrationInitial)}`}
            {...shared}
            target={{ kind: 'registration' }}
            label={t('edit.registrationAnswers')}
            initial={registrationInitial}
          />
        </EditorTile>
      ) : null}
      {detail.participants.map((participant) => {
        const initial = participantInitialOf(participant);
        const participantName = t('name', { first: participant.firstName, last: participant.lastName });

        return (
          <EditorTile key={participant.id} title={participantName}>
            <AnswersEditor
              key={`${participant.id}-${JSON.stringify(initial)}`}
              {...shared}
              target={{ kind: 'participant', participantId: participant.id }}
              label={participantName}
              initial={initial}
            />
          </EditorTile>
        );
      })}
      <EditorTile title={t('edit.addParticipant')}>
        <AnswersEditor
          key={`new-${detail.participants.length}`}
          {...shared}
          target={{ kind: 'addParticipant' }}
          initial={{}}
        />
      </EditorTile>
    </Card>
  );
}
