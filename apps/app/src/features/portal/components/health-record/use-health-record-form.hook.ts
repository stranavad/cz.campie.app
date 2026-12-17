import { useBlocker, useNavigate } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { AnswerValue } from '@repo/schema/form-engine';
import { checkHealthAnswers, type GuardianParticipantHealthRecord } from '@repo/schema/health';
import { errorResponseSchema } from '@repo/schema/shared';

import { useCompleteHealthRecordMutation, useSaveHealthRecordMutation } from '@/features/portal/api/portal.queries';
import { SIBLING_COPY_KEYS } from '@/features/portal/components/health-record/health-record.constant';
import {
  clearStoredDraft,
  copySiblingInsurerAndGp,
  failureCodeOf,
  indexFieldErrors,
  readStoredDraft,
  sameHealthDraft,
  toMedicationDrafts,
  toMedicationPayload,
  writeStoredDraft,
  type MedicationDraft,
} from '@/features/portal/components/health-record/health-record.helper';
import { HttpError } from '@/lib/api';
import { toast } from '@/lib/toast';

interface FormSnapshot {
  readonly answers: Record<string, AnswerValue>;
  readonly medications: MedicationDraft[];
}

function initialFormState(registrationId: string, record: GuardianParticipantHealthRecord) {
  const server: FormSnapshot = {
    answers: record.answers,
    medications: toMedicationDrafts(record.medications),
  };
  const stored = readStoredDraft(registrationId, record.participantId, record.formVersionId, record.version);

  if (stored !== null && !sameHealthDraft(stored, server)) {
    return {
      answers: stored.answers,
      medications: stored.medications,
      restored: true,
    };
  }

  return { ...server, restored: false };
}

/**
 * Manage one Participant's editable Health record form: local state, sessionStorage draft backup, unsaved-
 * changes leave guard, inline validation, sibling insurer/GP copy, and draft vs complete submissions.
 * @param registrationId Registration id
 * @param record the Participant's Health record from the server
 * @param onReload reload the latest server version on 409 conflict
 */
export function useHealthRecordForm(
  registrationId: string,
  record: GuardianParticipantHealthRecord,
  onReload: () => Promise<GuardianParticipantHealthRecord | undefined>,
) {
  const { t } = useTranslation('portal');
  const { t: tCommon } = useTranslation();
  const navigate = useNavigate();
  const saveMutation = useSaveHealthRecordMutation(registrationId);
  const completeMutation = useCompleteHealthRecordMutation(registrationId);
  const bypassBlockerRef = useRef(false);

  const serverSnapshot: FormSnapshot = {
    answers: record.answers,
    medications: toMedicationDrafts(record.medications),
  };

  const [initial] = useState(() => initialFormState(registrationId, record));
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>(initial.answers);
  const [medications, setMedications] = useState<MedicationDraft[]>(initial.medications);
  const [restoredFromStorage, setRestoredFromStorage] = useState(initial.restored);
  const [fieldErrors, setFieldErrors] = useState<
    ReadonlyMap<string, { readonly code: string; readonly params?: Readonly<Record<string, number>> }>
  >(new Map());
  const [statusMessage, setStatusMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [conflict, setConflict] = useState(false);

  const dirty = !sameHealthDraft({ answers, medications }, serverSnapshot);
  const busy = saveMutation.isPending || completeMutation.isPending;

  // Keep a sessionStorage draft backup whenever the Guardian has unsaved changes.
  useEffect(() => {
    if (dirty) {
      writeStoredDraft(registrationId, record.participantId, {
        formVersionId: record.formVersionId,
        baseVersion: record.version,
        answers,
        medications,
      });
    } else {
      clearStoredDraft(registrationId, record.participantId);
    }
  }, [answers, dirty, medications, record.formVersionId, record.participantId, record.version, registrationId]);

  // Warn on tab close or reload when there are unsaved changes.
  useEffect(() => {
    if (!dirty) {
      return;
    }

    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };

    window.addEventListener('beforeunload', onBeforeUnload);

    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  // Guard SPA navigation when dirty so Guardians never silently lose edits.
  const blocker = useBlocker({
    shouldBlockFn: () => !bypassBlockerRef.current && dirty,
    withResolver: true,
    enableBeforeUnload: false,
  });

  const translateError = (key: string): string | null => {
    const entry = fieldErrors.get(key);

    if (entry === undefined) {
      return null;
    }

    return tCommon(`form.errors.${entry.code}` as 'form.errors.form_answer_invalid', {
      ...entry.params,
      defaultValue: tCommon('form.errors.form_answer_invalid'),
    });
  };

  const setAnswer = (key: string, value: AnswerValue) => {
    setStatusMessage(null);
    setConflict(false);
    setAnswers((current) => {
      const next = { ...current, [key]: value };

      if (key === 'insurer' && value !== 'other') {
        delete next.insurerOther;
      }

      return next;
    });
    setFieldErrors((current) => {
      if (!current.has(`answers.${key}`)) {
        return current;
      }

      const next = new Map(current);
      next.delete(`answers.${key}`);

      return next;
    });
  };

  const addMedication = () => {
    setStatusMessage(null);
    setConflict(false);
    setMedications((current) => [...current, { name: '', dosage: '', purpose: '', selfAdminister: false }]);
  };

  const updateMedication = (index: number, patch: Partial<MedicationDraft>) => {
    setStatusMessage(null);
    setConflict(false);
    setMedications((current) => current.map((item, i) => (i === index ? { ...item, ...patch } : item)));
    setFieldErrors((current) => {
      const next = new Map(current);

      for (const field of Object.keys(patch)) {
        next.delete(`medications.${index}.${field}`);
      }
      next.delete('medications');

      return next;
    });
  };

  const removeMedication = (index: number) => {
    setStatusMessage(null);
    setConflict(false);
    setMedications((current) => current.filter((_, i) => i !== index));
    setFieldErrors(new Map());
  };

  const copyFromSibling = (sibling: GuardianParticipantHealthRecord) => {
    setStatusMessage({ tone: 'success', text: t('healthRecord.copiedSibling') });
    setConflict(false);
    setAnswers((current) => copySiblingInsurerAndGp(current, sibling.answers, record.definition));
    setFieldErrors((current) => {
      const next = new Map(current);

      for (const key of SIBLING_COPY_KEYS) {
        next.delete(`answers.${key}`);
      }

      return next;
    });
  };

  const discardLocalDraft = () => {
    clearStoredDraft(registrationId, record.participantId);
    setAnswers(serverSnapshot.answers);
    setMedications(serverSnapshot.medications);
    setRestoredFromStorage(false);
    setFieldErrors(new Map());
    setStatusMessage(null);
    setConflict(false);
  };

  const handleFailure = (error: unknown) => {
    const code = failureCodeOf(error);

    if (code === 'health_record_conflict') {
      setConflict(true);
      setStatusMessage(null);

      return;
    }

    if (error instanceof HttpError) {
      const parsed = errorResponseSchema.safeParse(error.details);

      if (parsed.success && parsed.data.fields !== undefined && parsed.data.fields.length > 0) {
        setFieldErrors(indexFieldErrors(parsed.data.fields));
      }
    }

    setStatusMessage({ tone: 'danger', text: t(`healthRecord.failure.${code}`) });
  };

  const submit = async (intent: 'draft' | 'complete') => {
    const payloadMedications = toMedicationPayload(medications);
    const mode = intent === 'complete' || record.status === 'filled' ? 'complete' : 'draft';
    const checked = checkHealthAnswers(record.definition, { answers, medications: payloadMedications }, { mode });

    if (checked.errors.length > 0) {
      setFieldErrors(indexFieldErrors(checked.errors));
      setStatusMessage({ tone: 'danger', text: t('healthRecord.failure.health_record_invalid') });

      return;
    }

    setFieldErrors(new Map());
    setStatusMessage(null);
    setConflict(false);

    try {
      const updated =
        intent === 'complete'
          ? await completeMutation.mutateAsync({
              participantId: record.participantId,
              body: { version: record.version, answers, medications: payloadMedications },
            })
          : await saveMutation.mutateAsync({
              participantId: record.participantId,
              body: { version: record.version, answers, medications: payloadMedications },
            });

      clearStoredDraft(registrationId, record.participantId);
      setAnswers(updated.answers);
      setMedications(toMedicationDrafts(updated.medications));
      setRestoredFromStorage(false);
      bypassBlockerRef.current = true;
      toast.success(tCommon('toast.saved'), { id: `portal-health-${record.participantId}` });
      void navigate({ to: '/organisation/portal' });
    } catch (error) {
      handleFailure(error);
    }
  };

  const reloadLatest = async () => {
    clearStoredDraft(registrationId, record.participantId);
    const refreshed = await onReload();

    if (refreshed !== undefined) {
      setAnswers(refreshed.answers);
      setMedications(toMedicationDrafts(refreshed.medications));
    }

    setConflict(false);
    setRestoredFromStorage(false);
    setFieldErrors(new Map());
    setStatusMessage(null);
  };

  // Refresh the server concurrency version while keeping the Guardian's unsaved edits so they can review and
  // save deliberately on top instead of losing work.
  const keepMineOnLatest = async () => {
    const refreshed = await onReload();

    if (refreshed === undefined) {
      setStatusMessage({ tone: 'danger', text: t('healthRecord.failure.unexpected') });

      return;
    }

    setConflict(false);
    setFieldErrors(new Map());
    setStatusMessage({ tone: 'success', text: t('healthRecord.conflict.keptMine') });
  };

  return {
    answers,
    medications,
    dirty,
    busy,
    savingDraft: saveMutation.isPending,
    completing: completeMutation.isPending,
    restoredFromStorage,
    statusMessage,
    conflict,
    blocker,
    errorOf: translateError,
    setAnswer,
    addMedication,
    updateMedication,
    removeMedication,
    copyFromSibling,
    discardLocalDraft,
    saveDraft: () => void submit('draft'),
    complete: () => void submit('complete'),
    reloadLatest: () => void reloadLatest(),
    keepMineOnLatest: () => void keepMineOnLatest(),
  };
}
