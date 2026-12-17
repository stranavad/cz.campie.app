import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { CustomField, CustomFieldType, StandardFieldState } from '@repo/schema/form-engine';
import {
  saveHealthFormDraftBodySchema,
  type HealthAttachmentsState,
  type HealthForm,
  type HealthFormDefinition,
  type HealthMedicationsState,
} from '@repo/schema/health';

import { useDiscardHealthFormDraftMutation, useSaveHealthFormMutation } from '@/features/camps/api/camps.queries';
import { asHealth, newCustomField } from '@/features/camps/components/registration-form-section/custom-field.helper';
import { HttpError } from '@/lib/api';
import { toast } from '@/lib/toast';

export type HealthBuilderStatus =
  'invalid' | 'invalid_days' | 'health_form_field_changed' | 'health_form_definition_invalid' | 'failed' | null;

const REFUSALS = ['health_form_field_changed', 'health_form_definition_invalid'] as const;

export function useHealthFormBuilder(organisationId: string, campId: string, form: HealthForm) {
  const { t } = useTranslation('camps');
  const save = useSaveHealthFormMutation(organisationId, campId);
  const discard = useDiscardHealthFormDraftMutation(organisationId, campId);
  // Null while untouched here so a background refetch reflects immediately without copying API data into state.
  const [editedDefinition, setEditedDefinition] = useState<HealthFormDefinition | null>(null);
  const [editedCompleteByDaysInput, setEditedCompleteByDaysInput] = useState<string | null>(null);
  const [status, setStatus] = useState<HealthBuilderStatus>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newType, setNewType] = useState<CustomFieldType>('short_text');
  const [isPreviewing, setPreviewing] = useState(false);
  const [isConfirmingPublish, setConfirmingPublish] = useState(false);

  const definition = editedDefinition ?? form.draft;
  const completeByDaysInput =
    editedCompleteByDaysInput ??
    (form.completeByDaysBeforeStart === null ? '' : String(form.completeByDaysBeforeStart));
  const isEdited = editedDefinition !== null || editedCompleteByDaysInput !== null;
  const hasDefinitionChanges = editedDefinition !== null || form.draftChanged;

  const setDefinition = (changed: HealthFormDefinition) => setEditedDefinition(changed);

  const setCompleteByDaysInput = (value: string) => setEditedCompleteByDaysInput(value);

  const setCustom = (custom: CustomField[]) => setDefinition({ ...definition, custom });

  const parseCompleteByDays = (): number | null | 'invalid' => {
    const trimmed = completeByDaysInput.trim();

    if (trimmed === '') {
      return null;
    }

    if (!/^\d+$/.test(trimmed)) {
      return 'invalid';
    }

    return Number(trimmed);
  };

  const submit = (publish: boolean) => {
    setStatus(null);

    if (publish && !isEdited) {
      save.mutate(
        { draft: null, publish: true },
        {
          onSuccess: () => {
            setConfirmingPublish(false);
            toast.success(t('healthForm.status.published'), { id: `health-form-${campId}` });
          },
          onError: (error) => {
            const code = error instanceof HttpError ? error.code : undefined;

            setConfirmingPublish(false);
            setStatus(REFUSALS.find((refusal) => refusal === code) ?? 'failed');
          },
        },
      );

      return;
    }

    const parsedDays = parseCompleteByDays();

    if (parsedDays === 'invalid') {
      setStatus('invalid_days');

      return;
    }

    const draft = { definition, completeByDaysBeforeStart: parsedDays };
    const checked = saveHealthFormDraftBodySchema.safeParse(draft);

    if (!checked.success) {
      setStatus(
        checked.error.issues.some(({ path }) => path[0] === 'completeByDaysBeforeStart') ? 'invalid_days' : 'invalid',
      );

      return;
    }

    save.mutate(
      { draft: checked.data, publish },
      {
        onSuccess: () => {
          setEditedDefinition(null);
          setEditedCompleteByDaysInput(null);
          setConfirmingPublish(false);
          toast.success(t(publish ? 'healthForm.status.published' : 'healthForm.status.saved'), {
            id: `health-form-${campId}`,
          });
        },
        onError: (error) => {
          const code = error instanceof HttpError ? error.code : undefined;

          setConfirmingPublish(false);
          setStatus(REFUSALS.find((refusal) => refusal === code) ?? 'failed');
        },
      },
    );
  };

  const requestPublish = () => {
    if (form.impact.inProgressCount > 0 || form.impact.filledCount > 0) {
      setConfirmingPublish(true);

      return;
    }

    submit(true);
  };

  return {
    definition,
    completeByDaysInput,
    setCompleteByDaysInput,
    status,
    isEdited,
    hasChanges: isEdited || form.draftChanged,
    hasDefinitionChanges,
    isSaving: save.isPending || discard.isPending,
    isPreviewing,
    togglePreview: () => setPreviewing(!isPreviewing),
    isConfirmingPublish,
    setConfirmingPublish,
    setStandardField: (key: string, state: StandardFieldState) => {
      const insurerState = definition.standard.find((field) => field.key === 'insurer')?.state ?? 'off';

      if (key === 'insurerOther' && state !== 'off' && insurerState === 'off') {
        return;
      }

      let standard = definition.standard.some((field) => field.key === key)
        ? definition.standard.map((field) => (field.key === key ? { key, state } : field))
        : [...definition.standard, { key, state }];

      // Turning insurer off also switches insurerOther off so the draft stays valid.
      if (key === 'insurer' && state === 'off') {
        standard = standard.map((field) =>
          field.key === 'insurerOther' ? { key: 'insurerOther', state: 'off' } : field,
        );
      }

      setDefinition({ ...definition, standard });
    },
    setMedications: (medications: HealthMedicationsState) => setDefinition({ ...definition, medications }),
    setAttachments: (attachments: HealthAttachmentsState) => setDefinition({ ...definition, attachments }),
    selected: definition.custom.find((field) => field.id === selectedId) ?? null,
    select: (id: string | null) => setSelectedId(id),
    newType,
    setNewType,
    addField: (label: string) => {
      const field = asHealth(newCustomField(newType, label), true);

      setCustom([...definition.custom, field]);
      setSelectedId(field.id);
    },
    updateField: (field: CustomField) =>
      setCustom(definition.custom.map((current) => (current.id === field.id ? asHealth(field, true) : current))),
    removeField: (id: string) => {
      setCustom(definition.custom.filter((field) => field.id !== id));
      setSelectedId(null);
    },
    moveField: (id: string, by: -1 | 1) => {
      const from = definition.custom.findIndex((field) => field.id === id);
      const to = from + by;
      const moved = definition.custom[from];

      if (moved === undefined || to < 0 || to >= definition.custom.length) {
        return;
      }

      const rest = definition.custom.filter((field) => field.id !== id);
      setCustom([...rest.slice(0, to), moved, ...rest.slice(to)]);
    },
    save: () => submit(false),
    requestPublish,
    confirmPublish: () => submit(true),
    discard: () => {
      if (form.latest === null) {
        return;
      }

      setStatus(null);
      discard.mutate(
        {
          definition: form.latest.definition,
          completeByDaysBeforeStart: form.completeByDaysBeforeStart,
        },
        {
          onSuccess: () => {
            setEditedDefinition(null);
            setEditedCompleteByDaysInput(null);
            setSelectedId(null);
            toast.success(t('healthForm.status.discarded'), { id: `health-form-${campId}` });
          },
          onError: () => setStatus('failed'),
        },
      );
    },
  };
}
