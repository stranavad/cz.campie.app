import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';

import type { PublicTurnus } from '@repo/schema/camps';

import { useCampPreviewQuery, useCompleteSetupWizardMutation, useRegistrationFormQuery } from '@/core/camps';

export type PreviewTab = 'page' | 'form' | 'email';

export function useStepPreviewLaunch(organisationId: string, campId: string, canWrite: boolean) {
  const navigate = useNavigate();
  const preview = useCampPreviewQuery(organisationId, campId);
  const form = useRegistrationFormQuery(organisationId, campId);
  const complete = useCompleteSetupWizardMutation(organisationId, campId);

  const [activeTab, setActiveTab] = useState<PreviewTab>('page');
  const [selectedTurnusId, setSelectedTurnusId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [finishFailed, setFinishFailed] = useState(false);

  const turnusy = preview.data?.turnusy ?? [];
  const activeTurnus: PublicTurnus | null = turnusy.find(({ id }) => id === selectedTurnusId) ?? turnusy[0] ?? null;

  const openFormForTurnus = (turnus: PublicTurnus) => {
    setSelectedTurnusId(turnus.id);
    setActiveTab('form');
  };

  const copyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const finish = async () => {
    setFinishFailed(false);

    try {
      if (canWrite) {
        await complete.mutateAsync();
      }

      await navigate({ to: '/platform' });
    } catch {
      setFinishFailed(true);
    }
  };

  return {
    isLoading: preview.isPending || form.isPending,
    preview: preview.data,
    form: form.data,
    activeTab,
    setActiveTab,
    activeTurnus,
    openFormForTurnus,
    copied,
    copyUrl,
    isFinishing: complete.isPending,
    finishFailed,
    finish,
  };
}
