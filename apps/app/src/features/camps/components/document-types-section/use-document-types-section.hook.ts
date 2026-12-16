import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { DocumentType, GeneratedDocumentTemplate } from '@repo/schema/documents';

import { useTurnusyQuery } from '@/core/camp-list';
import { useCampQuery, useDocumentTypeMutations, useDocumentTypesQuery } from '@/features/camps/api/camps.queries';

// The Camp's Document types, which one is open to edit, starter creation when generatedDocuments is on, and
// the names of the Turnusy a download is for.
export function useDocumentTypesSection(organisationId: string, campId: string) {
  const { t } = useTranslation('camps');
  const camp = useCampQuery(organisationId, campId);
  const types = useDocumentTypesQuery(organisationId, campId);
  const turnusy = useTurnusyQuery(organisationId, campId);
  const mutations = useDocumentTypeMutations(organisationId, campId);
  // null: a new type; undefined: none opened.
  const [openId, setOpenId] = useState<string | null | undefined>(undefined);

  const existingTemplates = new Set(
    (types.data ?? []).flatMap(({ generatedTemplate }) => (generatedTemplate === null ? [] : [generatedTemplate])),
  );

  const addStarter = (template: GeneratedDocumentTemplate) => {
    mutations.save.mutate({
      id: null,
      body: {
        kind: 'requirement',
        name: t(`documentTypes.starters.${template}.name`),
        description: t(`documentTypes.starters.${template}.description`),
        dueDate: null,
        health: true,
        generatedTemplate: template,
        submissionMode: template === 'bezinfekcnost' ? 'paper_at_checkin' : 'anytime',
        openDaysBeforeStart: null,
        turnusIds: [],
      },
    });
  };

  return {
    types,
    openId,
    open: setOpenId,
    close: () => setOpenId(undefined),
    hasNone: types.data?.length === 0,
    generatedDocumentsEnabled: camp.data?.modules.generatedDocuments ?? false,
    hasTemplate: (template: GeneratedDocumentTemplate) => existingTemplates.has(template),
    addStarter,
    isAddingStarter: mutations.save.isPending,
    starterFailed: mutations.save.isError,
    // Null when the type is for every Turnus.
    turnusNamesOf: ({ turnusIds }: DocumentType) => {
      const names = (turnusy.data ?? []).filter(({ id }) => turnusIds.includes(id)).map(({ name }) => name);

      return names.length === 0 ? null : names.join(', ');
    },
  };
}
