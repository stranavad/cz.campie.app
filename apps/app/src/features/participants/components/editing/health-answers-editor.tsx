import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { REGISTRATION_FIELD_CATALOGUE } from '@repo/schema/camps';
import {
  fieldSensitivity,
  formFields,
  type Answers,
  type AnswerValue,
  type FieldScope,
  type FormDefinition,
} from '@repo/schema/form-engine';
import type { EditAnswersBody, RegistrationDetail } from '@repo/schema/registrations';

import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { RegistrationField } from '@/core/registration-form';
import { useUnsavedEntry } from '@/core/unsaved';
import { useEditHealthAnswersMutation } from '@/features/participants/api/participants.queries';
import {
  changedAnswers,
  formErrorCodeOf,
  initialAnswersOf,
  readSaveError,
} from '@/features/participants/components/editing/answers-editor.helper';
import { EditorTile } from '@/features/participants/components/editing/editor-tile';
import { toast } from '@/lib/toast';

interface ScopeHealthEditorProps {
  organisationId: string;
  registrationId: string;
  entryId: string;
  label: string;
  definition: FormDefinition;
  scope: FieldScope;
  initial: Answers;
  toBody: (answers: Answers) => EditAnswersBody;
}

function ScopeHealthEditor(props: ScopeHealthEditorProps) {
  const { t } = useTranslation('participants');
  const { t: tCommon } = useTranslation();
  const editHealth = useEditHealthAnswersMutation(props.organisationId, props.registrationId);
  const [answers, setAnswers] = useState<Answers>(props.initial);
  const fields = formFields(props.definition, REGISTRATION_FIELD_CATALOGUE, props.scope).filter(
    (field) => fieldSensitivity(field) === 'health',
  );
  const changed = changedAnswers(fields, answers, props.initial);
  const hasChanges = Object.keys(changed).length > 0;
  const saveError = readSaveError(editHealth.error);

  useUnsavedEntry({
    id: props.entryId,
    label: props.label,
    isDirty: fields.length > 0 && hasChanges,
    isSaving: editHealth.isPending,
    onSave: () =>
      editHealth.mutate(props.toBody(changed), {
        onSuccess: () => toast.success(tCommon('toast.saved'), { id: props.entryId }),
      }),
    onDiscard: () => {
      setAnswers(props.initial);
      editHealth.reset();
    },
  });

  if (fields.length === 0) {
    return null;
  }

  const fieldError = (key: string): string | null => {
    const match = saveError.fields.find((error) => error.path.at(-1) === key);

    if (match === undefined) {
      return null;
    }

    const code = formErrorCodeOf(match.code);

    return code === null
      ? tCommon('form.errors.form_answer_invalid')
      : tCommon(`form.errors.${code}`, { ...match.params });
  };

  return (
    <div className="flex flex-col gap-4">
      {fields.map((field) => (
        <RegistrationField
          key={field.key}
          field={field}
          value={answers[field.key]}
          message={fieldError(field.key)}
          onChange={(value: AnswerValue) => {
            setAnswers({ ...answers, [field.key]: value });

            if (editHealth.isError) {
              editHealth.reset();
            }
          }}
        />
      ))}
      {saveError.code !== null && saveError.fields.length === 0 ? (
        <p role="alert" className="text-sm text-destructive">
          {t('edit.failed')}
        </p>
      ) : null}
    </div>
  );
}

interface HealthAnswersEditorProps {
  organisationId: string;
  detail: RegistrationDetail;
}

// Health-only answers editor for admins holding Health write without Registrations write.
export function HealthAnswersEditor({ organisationId, detail }: HealthAnswersEditorProps) {
  const { t } = useTranslation('participants');
  const hasRegistrationHealth = formFields(detail.latestDefinition, REGISTRATION_FIELD_CATALOGUE, 'registration').some(
    (field) => fieldSensitivity(field) === 'health',
  );
  const hasParticipantHealth = formFields(detail.latestDefinition, REGISTRATION_FIELD_CATALOGUE, 'participant').some(
    (field) => fieldSensitivity(field) === 'health',
  );
  const registrationInitial = initialAnswersOf(detail.registrationAnswers);

  return (
    <Card>
      <CardHeader className="flex-col gap-1">
        <CardTitle>{t('edit.healthTitle')}</CardTitle>
        <CardDescription>{t('edit.healthIntro')}</CardDescription>
      </CardHeader>
      {!hasRegistrationHealth && !hasParticipantHealth ? (
        <p className="text-sm text-muted-foreground">{t('edit.noHealthFields')}</p>
      ) : null}
      {hasRegistrationHealth ? (
        <EditorTile title={t('edit.registrationAnswers')}>
          <ScopeHealthEditor
            key={JSON.stringify(registrationInitial)}
            organisationId={organisationId}
            registrationId={detail.id}
            entryId={`health-answers-${detail.id}-registration`}
            label={t('edit.registrationAnswers')}
            definition={detail.latestDefinition}
            scope="registration"
            initial={registrationInitial}
            toBody={(answers) => ({ registration: answers, participants: [] })}
          />
        </EditorTile>
      ) : null}
      {hasParticipantHealth
        ? detail.participants.map((participant) => {
            const initial = initialAnswersOf(participant.answers);
            const participantName = t('name', { first: participant.firstName, last: participant.lastName });

            return (
              <EditorTile key={participant.id} title={participantName}>
                <ScopeHealthEditor
                  key={`${participant.id}-${JSON.stringify(initial)}`}
                  organisationId={organisationId}
                  registrationId={detail.id}
                  entryId={`health-answers-${detail.id}-${participant.id}`}
                  label={participantName}
                  definition={detail.latestDefinition}
                  scope="participant"
                  initial={initial}
                  toBody={(answers) => ({
                    registration: {},
                    participants: [{ participantId: participant.id, answers }],
                  })}
                />
              </EditorTile>
            );
          })
        : null}
    </Card>
  );
}
