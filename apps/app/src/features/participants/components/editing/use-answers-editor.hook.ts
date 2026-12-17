import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { REGISTRATION_FIELD_CATALOGUE } from '@repo/schema/camps';
import {
  fieldSensitivity,
  formFields,
  type Answers,
  type AnswerValue,
  type FormDefinition,
} from '@repo/schema/form-engine';
import type { AddParticipantBody, EditAnswersBody } from '@repo/schema/registrations';

import { participantsKeys } from '@/features/participants/api/participants.keys';
import {
  useAddParticipantMutation,
  useAddParticipantPreviewQuery,
  useEditAnswersMutation,
  useEditAnswersPreviewQuery,
} from '@/features/participants/api/participants.queries';
import {
  changedAnswers,
  formErrorCodeOf,
  priceableAnswers,
  readSaveError,
} from '@/features/participants/components/editing/answers-editor.helper';
import { useDebouncedValue } from '@/lib/hooks/use-debounced-value.hook';
import { toast } from '@/lib/toast';

export type AnswersEditorTarget =
  { kind: 'registration' } | { kind: 'participant'; participantId: string } | { kind: 'addParticipant' };

export interface AnswersEditorConfig {
  organisationId: string;
  registrationId: string;
  definition: FormDefinition;
  target: AnswersEditorTarget;
  initial: Answers;
  // Whether health data may be answered here, which takes Health write.
  withHealth: boolean;
}

const PREVIEW_DEBOUNCE_MS = 250;

// Owns answer state, automatic live price preview for priceable changes (and new Participants), saving and
// field-level error reporting for one scope tile of the admin Registration editor.
export function useAnswersEditor(config: AnswersEditorConfig) {
  const { organisationId, registrationId, definition, target, initial, withHealth } = config;
  const { t } = useTranslation('participants');
  const { t: tCommon } = useTranslation();
  const queryClient = useQueryClient();
  const [answers, setAnswers] = useState<Answers>(initial);
  const editMutation = useEditAnswersMutation(organisationId, registrationId);
  const addMutation = useAddParticipantMutation(organisationId, registrationId);
  const isAdd = target.kind === 'addParticipant';
  const scope = target.kind === 'registration' ? 'registration' : 'participant';
  const fields = formFields(definition, REGISTRATION_FIELD_CATALOGUE, scope)
    .filter((field) => withHealth || fieldSensitivity(field) !== 'health')
    .filter((field) => scope === 'participant' || field.tier !== 'core');
  const changed = changedAnswers(fields, answers, initial);
  const hasChanges = Object.keys(changed).length > 0;
  const priceable = priceableAnswers(fields, changed);
  const needsEditPreview = !isAdd && Object.keys(priceable).length > 0;
  const editPreviewBody: EditAnswersBody | null = !needsEditPreview
    ? null
    : target.kind === 'registration'
      ? { registration: priceable, participants: [] }
      : { registration: {}, participants: [{ participantId: target.participantId, answers: priceable }] };
  const addPreviewBody: AddParticipantBody | null = isAdd ? { answers: priceable } : null;
  const editPreviewKey = JSON.stringify(editPreviewBody);
  const addPreviewKey = JSON.stringify(addPreviewBody);
  const settledEditKey = useDebouncedValue(editPreviewKey, PREVIEW_DEBOUNCE_MS);
  const settledAddKey = useDebouncedValue(addPreviewKey, PREVIEW_DEBOUNCE_MS);
  const editPreview = useEditAnswersPreviewQuery(
    organisationId,
    registrationId,
    needsEditPreview ? (JSON.parse(settledEditKey) as EditAnswersBody | null) : null,
  );
  const addPreview = useAddParticipantPreviewQuery(
    organisationId,
    registrationId,
    isAdd ? (JSON.parse(settledAddKey) as AddParticipantBody | null) : null,
  );
  const activePreview = isAdd ? addPreview : editPreview;
  const activeKey = isAdd ? addPreviewKey : editPreviewKey;
  const activeSettledKey = isAdd ? settledAddKey : settledEditKey;
  const usesPreview = isAdd || needsEditPreview;
  const isPreviewSettling = usesPreview && (activeSettledKey !== activeKey || activePreview.isFetching);
  const preview = usesPreview ? (activePreview.data ?? null) : null;
  const isPreviewError = usesPreview && activePreview.isError && !isPreviewSettling;
  const expectedLines = usesPreview ? (activePreview.data?.lines ?? null) : [];
  const activeMutation = isAdd ? addMutation : editMutation;
  const saveError = readSaveError(activeMutation.error);
  const isPriceChanged = saveError.code === 'price_changed';
  const isSaving = activeMutation.isPending;

  const setAnswer = (key: string, value: AnswerValue) => {
    setAnswers({ ...answers, [key]: value });

    if (activeMutation.isError) {
      activeMutation.reset();
    }
  };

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

  const generalError = isPriceChanged
    ? t('edit.priceChanged')
    : saveError.code !== null && saveError.fields.length === 0
      ? t('edit.failed')
      : null;

  const onSaveError = (error: Error) => {
    if (readSaveError(error).code === 'price_changed') {
      void queryClient.invalidateQueries({
        queryKey: isAdd
          ? participantsKeys.addParticipantPreviewScope(organisationId, registrationId)
          : participantsKeys.editPreviewScope(organisationId, registrationId),
      });
    }
  };

  const save = () => {
    if (expectedLines === null || isSaving || isPreviewSettling) {
      return;
    }

    const onSuccess = () => toast.success(tCommon('toast.saved'), { id: `answers-${registrationId}` });

    if (target.kind === 'addParticipant') {
      addMutation.mutate({ answers: changed, expectedLines }, { onSuccess, onError: onSaveError });

      return;
    }

    if (!hasChanges) {
      return;
    }

    const body =
      target.kind === 'registration'
        ? { registration: changed, participants: [], expectedLines }
        : {
            registration: {},
            participants: [{ participantId: target.participantId, answers: changed }],
            expectedLines,
          };

    editMutation.mutate(body, { onSuccess, onError: onSaveError });
  };

  const discard = () => {
    setAnswers(initial);
    activeMutation.reset();
  };

  const canSave = !isSaving && !isPreviewSettling && !isPreviewError && expectedLines !== null && (isAdd || hasChanges);

  return {
    fields,
    answers,
    setAnswer,
    isAdd,
    hasChanges,
    isSaving,
    preview: preview !== null && preview.lines.length > 0 ? preview : null,
    isPreviewStale: preview !== null && preview.lines.length > 0 && isPreviewSettling,
    isPreviewError,
    retryPreview: () => void activePreview.refetch(),
    fieldError,
    generalError,
    canSave,
    save,
    discard,
  };
}
