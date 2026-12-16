import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { HealthIncidentEntry } from '@repo/schema/health';
import { instantFromPragueLocal, pragueLocalOf, pragueLocalSchema } from '@repo/schema/shared';

import { personName, useAccountQuery } from '@/core/account';
import { healthKeys } from '@/features/health/api/health.keys';
import {
  useCorrectHealthIncidentMutation,
  useCreateHealthIncidentMutation,
} from '@/features/health/api/health.queries';
import {
  clearIncidentDraft,
  hasMeaningfulIncidentDraft,
  incidentCorrectDraftKey,
  incidentCreateDraftKey,
  readIncidentDraft,
  writeIncidentDraft,
  type HealthIncidentDraft,
} from '@/features/health/helpers/health-log-draft.helper';
import {
  buildGuardianDraftFromIncident,
  healthLogFailureKeyOf,
  isTransientSaveError,
} from '@/features/health/helpers/health-log.helper';
import { uuidv7 } from '@/lib/utils';

interface UseHealthIncidentComposerOptions {
  organisationId: string;
  turnusId: string;
  editingIncident: HealthIncidentEntry | null;
  initialParticipantId?: string | null;
  healthIncidentSharedEmailEnabled: boolean;
  onSuccess: () => void;
}

function emptyDraft(defaultSignature: string): HealthIncidentDraft {
  return {
    id: uuidv7(),
    occurredAt: pragueLocalOf(new Date()),
    description: '',
    procedure: '',
    signature: defaultSignature,
    visibleToGuardians: false,
    guardianDescription: '',
    notifyGuardians: false,
  };
}

function draftFromIncident(incident: HealthIncidentEntry): HealthIncidentDraft {
  return {
    id: incident.id,
    occurredAt: pragueLocalOf(new Date(incident.occurredAt)),
    description: incident.description,
    procedure: incident.procedure,
    signature: incident.signature,
    visibleToGuardians: incident.visibleToGuardians,
    guardianDescription: incident.guardianDescription ?? '',
    notifyGuardians: false,
  };
}

function initialStateOf(
  organisationId: string,
  turnusId: string,
  editingIncident: HealthIncidentEntry | null,
  initialParticipantId: string | null,
  defaultSignature: string,
): { participantId: string | null; form: HealthIncidentDraft; draftRestored: boolean } {
  if (editingIncident !== null) {
    const saved = readIncidentDraft(incidentCorrectDraftKey(organisationId, editingIncident.id));

    return {
      participantId: editingIncident.participantId,
      form: saved ?? draftFromIncident(editingIncident),
      draftRestored: saved !== null,
    };
  }

  if (initialParticipantId !== null) {
    const saved = readIncidentDraft(incidentCreateDraftKey(organisationId, turnusId, initialParticipantId));

    if (saved !== null && hasMeaningfulIncidentDraft(saved)) {
      return {
        participantId: initialParticipantId,
        form: saved,
        draftRestored: true,
      };
    }

    return {
      participantId: initialParticipantId,
      form: emptyDraft(defaultSignature),
      draftRestored: false,
    };
  }

  return {
    participantId: null,
    form: emptyDraft(defaultSignature),
    draftRestored: false,
  };
}

export function useHealthIncidentComposer({
  organisationId,
  turnusId,
  editingIncident,
  initialParticipantId = null,
  healthIncidentSharedEmailEnabled,
  onSuccess,
}: UseHealthIncidentComposerOptions) {
  const { t } = useTranslation('health');
  const queryClient = useQueryClient();
  const account = useAccountQuery();
  const defaultSignature = account.data === undefined ? '' : personName(account.data);

  const initial = initialStateOf(organisationId, turnusId, editingIncident, initialParticipantId, defaultSignature);
  const [participantId, setParticipantId] = useState<string | null>(initial.participantId);
  const [form, setForm] = useState<HealthIncidentDraft>(initial.form);
  const [signatureTouched, setSignatureTouched] = useState(
    editingIncident !== null || initial.draftRestored || initial.form.signature !== '',
  );
  const [draftRestored, setDraftRestored] = useState(initial.draftRestored);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(false);

  const createMutation = useCreateHealthIncidentMutation(organisationId, turnusId);
  const correctMutation = useCorrectHealthIncidentMutation(organisationId, turnusId);
  const isPending = createMutation.isPending || correctMutation.isPending;

  const effectiveSignature = !signatureTouched && form.signature === '' ? defaultSignature : form.signature;
  const effectiveForm: HealthIncidentDraft =
    effectiveSignature === form.signature ? form : { ...form, signature: effectiveSignature };

  const draftKey =
    editingIncident !== null
      ? incidentCorrectDraftKey(organisationId, editingIncident.id)
      : participantId !== null
        ? incidentCreateDraftKey(organisationId, turnusId, participantId)
        : null;

  function persist(next: HealthIncidentDraft, targetKey: string | null) {
    if (targetKey === null) {
      return;
    }

    if (editingIncident === null && !hasMeaningfulIncidentDraft(next)) {
      clearIncidentDraft(targetKey);
      return;
    }

    writeIncidentDraft(targetKey, next);
  }

  function updateForm(patch: Partial<HealthIncidentDraft>) {
    setValidationError(null);
    setSubmitError(null);
    setCanRetry(false);

    if ('signature' in patch) {
      setSignatureTouched(true);
    }

    setForm((current) => {
      const base =
        !signatureTouched && current.signature === '' && defaultSignature !== ''
          ? { ...current, signature: defaultSignature }
          : current;
      const next = { ...base, ...patch };
      persist(next, draftKey);

      return next;
    });
  }

  function selectParticipant(nextParticipantId: string | null) {
    setValidationError(null);
    setSubmitError(null);
    setCanRetry(false);

    const previousParticipantId = participantId;
    setParticipantId(nextParticipantId);

    // Clearing the selected child ("Změnit dítě") resets the composer to a clean draft while keeping any
    // previously saved draft under the old child's key, so text can never leak onto another child.
    if (nextParticipantId === null) {
      setForm(emptyDraft(defaultSignature));
      setSignatureTouched(defaultSignature !== '');
      setDraftRestored(false);
      return;
    }

    const nextKey = incidentCreateDraftKey(organisationId, turnusId, nextParticipantId);
    const saved = readIncidentDraft(nextKey);

    if (saved !== null && hasMeaningfulIncidentDraft(saved)) {
      setForm(saved);
      setSignatureTouched(true);
      setDraftRestored(true);
      return;
    }

    // Carry typed fields over ONLY when the user typed before picking any child at all.
    if (previousParticipantId === null && hasMeaningfulIncidentDraft(effectiveForm)) {
      setForm(effectiveForm);
      setDraftRestored(false);
      writeIncidentDraft(nextKey, effectiveForm);
      return;
    }

    setForm(emptyDraft(defaultSignature));
    setSignatureTouched(defaultSignature !== '');
    setDraftRestored(false);
  }

  function discardDraft() {
    if (draftKey !== null) {
      clearIncidentDraft(draftKey);
    }

    setForm(editingIncident !== null ? draftFromIncident(editingIncident) : emptyDraft(defaultSignature));
    setSignatureTouched(editingIncident !== null || defaultSignature !== '');
    setDraftRestored(false);
    setValidationError(null);
    setSubmitError(null);
    setCanRetry(false);
  }

  function toggleVisibleToGuardians(visible: boolean) {
    updateForm({
      visibleToGuardians: visible,
      notifyGuardians: visible ? effectiveForm.notifyGuardians : false,
    });
  }

  function copyTextToGuardianDescription() {
    updateForm({
      guardianDescription: buildGuardianDraftFromIncident(effectiveForm.description, effectiveForm.procedure),
    });
  }

  async function submit() {
    setValidationError(null);
    setSubmitError(null);
    setCanRetry(false);

    if (participantId === null) {
      setValidationError(t('log.composer.validation.participantRequired'));
      return;
    }

    if (!pragueLocalSchema.safeParse(effectiveForm.occurredAt).success) {
      setValidationError(t('log.composer.validation.occurredAtInvalid'));
      return;
    }

    const description = effectiveForm.description.trim();
    const procedure = effectiveForm.procedure.trim();
    const signature = effectiveForm.signature.trim();
    const guardianDescription = effectiveForm.guardianDescription.trim();

    if (description === '') {
      setValidationError(t('log.composer.validation.descriptionRequired'));
      return;
    }

    if (procedure === '') {
      setValidationError(t('log.composer.validation.procedureRequired'));
      return;
    }

    if (signature === '') {
      setValidationError(t('log.composer.validation.signatureRequired'));
      return;
    }

    if (effectiveForm.visibleToGuardians && guardianDescription === '') {
      setValidationError(t('log.composer.validation.guardianDescriptionRequired'));
      return;
    }

    const occurredAtIso = instantFromPragueLocal(effectiveForm.occurredAt).toISOString();
    const notifyGuardians =
      effectiveForm.visibleToGuardians && healthIncidentSharedEmailEnabled && effectiveForm.notifyGuardians;
    const normalizedGuardianDescription = guardianDescription === '' ? null : guardianDescription;

    try {
      if (editingIncident === null) {
        const saved = await createMutation.mutateAsync({
          id: effectiveForm.id,
          participantId,
          occurredAt: occurredAtIso,
          description,
          procedure,
          signature,
          visibleToGuardians: effectiveForm.visibleToGuardians,
          guardianDescription: normalizedGuardianDescription,
          notifyGuardians,
        });

        // If an earlier attempt had already committed on the server before a weak-signal timeout and the
        // medic edited the form before retrying, append the updated text as the next revision so nothing is lost.
        const savedMatchesSubmitted =
          saved.description === description &&
          saved.procedure === procedure &&
          saved.signature === signature &&
          saved.visibleToGuardians === effectiveForm.visibleToGuardians &&
          saved.guardianDescription === normalizedGuardianDescription &&
          new Date(saved.occurredAt).getTime() === new Date(occurredAtIso).getTime() &&
          (!notifyGuardians || saved.notifiedGuardiansAt !== null);

        if (!savedMatchesSubmitted) {
          await correctMutation.mutateAsync({
            incidentId: saved.id,
            body: {
              expectedRevisionNumber: saved.revisionCount,
              occurredAt: occurredAtIso,
              description,
              procedure,
              signature,
              visibleToGuardians: effectiveForm.visibleToGuardians,
              guardianDescription: normalizedGuardianDescription,
              notifyGuardians,
            },
          });
        }
      } else {
        await correctMutation.mutateAsync({
          incidentId: editingIncident.id,
          body: {
            expectedRevisionNumber: editingIncident.revisionCount,
            occurredAt: occurredAtIso,
            description,
            procedure,
            signature,
            visibleToGuardians: effectiveForm.visibleToGuardians,
            guardianDescription: normalizedGuardianDescription,
            notifyGuardians,
          },
        });
      }

      if (draftKey !== null) {
        clearIncidentDraft(draftKey);
      }

      onSuccess();
    } catch (error) {
      const failureKey = healthLogFailureKeyOf(error);

      if (failureKey === 'health_incident_stale') {
        void queryClient.invalidateQueries({ queryKey: healthKeys.turnusLogScope(organisationId, turnusId) });
      }

      setCanRetry(isTransientSaveError(error));
      setSubmitError(t(`log.failure.${failureKey}`));
    }
  }

  return {
    participantId,
    form: effectiveForm,
    draftRestored,
    validationError,
    submitError,
    canRetry,
    isPending,
    selectParticipant,
    updateForm,
    discardDraft,
    toggleVisibleToGuardians,
    copyTextToGuardianDescription,
    submit,
  };
}
