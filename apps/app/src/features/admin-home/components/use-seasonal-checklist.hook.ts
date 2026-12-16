import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';

import { useCampQuery, useUpdateCampMutation } from '@/core/camps';
import { useSetupProgressQuery } from '@/core/setup-progress';
import {
  dismissSeasonalChecklist,
  isSeasonalChecklistDismissed,
} from '@/features/admin-home/components/seasonal-checklist.storage';

type SeasonalModuleTarget = 'consents' | 'documents';

// Wave 2 seasonal milestones on the admin home: shown only after Wave 1 is completed, derived from live
// database status. Clicking Consents or Documents auto-enables that module (when the admin can write Camp
// settings) before opening the corresponding Camp settings tab.
// The Health record milestone joins this list once Health record setup exists.
export function useSeasonalChecklist(organisationId: string, canWriteCamps: boolean) {
  const navigate = useNavigate();
  const progress = useSetupProgressQuery(organisationId);
  const data = progress.data;
  const campId = data !== undefined && data.wizardCompletedAt !== null ? (data.campId ?? '') : '';
  const camp = useCampQuery(organisationId, campId);
  const updateCamp = useUpdateCampMutation(organisationId, campId);
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const [isCollapsed, setCollapsed] = useState(false);
  const [enablingModule, setEnablingModule] = useState<SeasonalModuleTarget | null>(null);
  const [enableFailed, setEnableFailed] = useState(false);

  if (data === undefined || data.wizardCompletedAt === null || campId === '') {
    return null;
  }

  const currentKey = `${organisationId}:${campId}`;
  const isDismissed = dismissedKey === currentKey || isSeasonalChecklistDismissed(organisationId, campId);

  if (isDismissed) {
    return null;
  }

  const openModuleSection = async (module: SeasonalModuleTarget, section: 'souhlasy' | 'dokumenty') => {
    setEnableFailed(false);

    if (canWriteCamps && camp.data !== undefined && !camp.data.modules[module]) {
      setEnablingModule(module);

      try {
        await updateCamp.mutateAsync({ modules: { [module]: true } });
      } catch {
        setEnableFailed(true);
        setEnablingModule(null);

        return;
      }

      setEnablingModule(null);
    }

    await navigate({
      to: '/platform/tabory',
      search:
        section === 'souhlasy' ? { tabor: campId, sekce: section, vzor: true } : { tabor: campId, sekce: section },
    });
  };

  const isCampReady = !canWriteCamps || camp.data !== undefined || camp.isError;
  const doneCount = Number(data.seasonal.consents) + Number(data.seasonal.documents) + Number(data.seasonal.members);

  return {
    campId,
    seasonal: data.seasonal,
    doneCount,
    totalCount: 3,
    isCollapsed,
    toggleCollapsed: () => setCollapsed((value) => !value),
    dismiss: () => {
      dismissSeasonalChecklist(organisationId, campId);
      setDismissedKey(currentKey);
    },
    enablingModule,
    enableFailed,
    isConsentsReady: isCampReady,
    isDocumentsReady: isCampReady,
    openConsents: () => void openModuleSection('consents', 'souhlasy'),
    openDocuments: () => void openModuleSection('documents', 'dokumenty'),
  };
}
