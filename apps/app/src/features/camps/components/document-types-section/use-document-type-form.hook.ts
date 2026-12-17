import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  documentTypeBodySchema,
  type DocumentSubmissionMode,
  type DocumentType,
  type GeneratedDocumentTemplate,
} from '@repo/schema/documents';

import { useTurnusyQuery } from '@/core/camp-list';
import { useDocumentTypeMutations } from '@/features/camps/api/camps.queries';
import { toast } from '@/lib/toast';

const DEFAULT_OPEN_DAYS = 2;

// One Document type being written: its fields, the body they make, and the changes that save it.
export function useDocumentTypeForm(organisationId: string, campId: string, type: DocumentType | null) {
  const { t } = useTranslation('camps');
  const turnusy = useTurnusyQuery(organisationId, campId);
  const mutations = useDocumentTypeMutations(organisationId, campId);
  const [kind, setKind] = useState(type?.kind ?? 'requirement');
  const [name, setName] = useState(type?.name ?? '');
  const [description, setDescription] = useState(type?.description ?? '');
  const [dueDate, setDueDate] = useState(type?.dueDate ?? '');
  const [health, setHealth] = useState(type?.health ?? false);
  const [generatedTemplate, setGeneratedTemplateState] = useState<GeneratedDocumentTemplate | null>(
    type?.generatedTemplate ?? null,
  );
  const [submissionMode, setSubmissionModeState] = useState<DocumentSubmissionMode>(type?.submissionMode ?? 'anytime');
  const [openDaysText, setOpenDaysText] = useState(
    type?.openDaysBeforeStart !== null && type?.openDaysBeforeStart !== undefined
      ? String(type.openDaysBeforeStart)
      : String(DEFAULT_OPEN_DAYS),
  );
  const [isConfirmingRemoval, setConfirmingRemoval] = useState(false);
  const [turnusIds, setTurnusIds] = useState<readonly string[]>(type?.turnusIds ?? []);

  const parsedOpenDays =
    submissionMode === 'days_before_start' && /^\d+$/.test(openDaysText.trim())
      ? Number.parseInt(openDaysText.trim(), 10)
      : null;

  const setGeneratedTemplate = (next: GeneratedDocumentTemplate | null) => {
    setGeneratedTemplateState(next);

    if (next !== null) {
      setHealth(true);

      // Default Bezinfekčnost on new requirements to paper_at_checkin so guardians cannot upload invalid
      // declarations months early unless the Camp opts into days_before_start.
      if (next === 'bezinfekcnost' && type === null && submissionMode === 'anytime') {
        setSubmissionModeState('paper_at_checkin');
      }
    }
  };

  const setSubmissionMode = (next: DocumentSubmissionMode) => {
    setSubmissionModeState(next);

    if (next === 'days_before_start' && openDaysText.trim() === '') {
      setOpenDaysText(String(DEFAULT_OPEN_DAYS));
    }
  };

  // A Turnus removed since is dropped, so saving never names one the Camp no longer has.
  const existing = new Set((turnusy.data ?? []).map(({ id }) => id));
  const body = documentTypeBodySchema.safeParse({
    kind,
    name,
    description,
    dueDate: kind === 'requirement' && dueDate !== '' ? dueDate : null,
    health: kind === 'requirement' ? (generatedTemplate !== null ? true : health) : false,
    generatedTemplate: kind === 'requirement' ? generatedTemplate : null,
    submissionMode: kind === 'requirement' ? submissionMode : 'anytime',
    openDaysBeforeStart: kind === 'requirement' && submissionMode === 'days_before_start' ? parsedOpenDays : null,
    turnusIds: kind === 'download' ? turnusIds.filter((id) => existing.has(id)) : [],
  });

  return {
    turnusy: turnusy.data ?? [],
    mutations,
    kind,
    setKind,
    name,
    setName,
    description,
    setDescription,
    dueDate,
    setDueDate,
    health: generatedTemplate !== null ? true : health,
    setHealth,
    generatedTemplate,
    setGeneratedTemplate,
    submissionMode,
    setSubmissionMode,
    openDaysText,
    setOpenDaysText,
    turnusIds,
    setTurnusChosen: (turnusId: string, chosen: boolean) =>
      setTurnusIds(chosen ? [...turnusIds, turnusId] : turnusIds.filter((id) => id !== turnusId)),
    canSave: body.success && !mutations.save.isPending,
    save: (onDone: () => void) => {
      if (body.success) {
        mutations.save.mutate(
          { id: type?.id ?? null, body: body.data },
          {
            onSuccess: () => {
              toast.success(t('saved'), { id: 'document-type' });
              onDone();
            },
          },
        );
      }
    },
    remove: (onDone: () => void) => {
      if (type !== null) {
        mutations.remove.mutate(type.id, {
          onSuccess: () => {
            toast.success(t('saved'), { id: 'document-type' });
            onDone();
          },
        });
      }
    },
    isConfirmingRemoval,
    setConfirmingRemoval,
    isRemoving: mutations.remove.isPending,
    saveFailed: mutations.save.isError || mutations.remove.isError,
  };
}
