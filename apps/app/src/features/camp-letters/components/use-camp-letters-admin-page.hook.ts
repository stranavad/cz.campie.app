import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  ADMIN_CAMP_LETTER_ERROR_CODES,
  type AdminCampLetter,
  type AdminCampLetterErrorCode,
  type CampLetterPrintMode,
  type CampLetterQueue,
} from '@repo/schema/camp-letters';

import { membershipAllows, useCurrentMembership } from '@/core/account';
import { pdfJobsService } from '@/core/pdf-jobs';
import { useSelectedTurnus } from '@/core/selected-turnus';
import { campLettersKeys } from '@/features/camp-letters/api/camp-letters.keys';
import {
  useAdminTurnusCampLettersQuery,
  useDeclineCampLetterMutation,
  useRestoreCampLetterMutation,
} from '@/features/camp-letters/api/camp-letters.queries';
import { campLettersAdminService } from '@/features/camp-letters/api/camp-letters.service';
import { HttpError } from '@/lib/api';

const ERROR_CODE_SET: ReadonlySet<string> = new Set(ADMIN_CAMP_LETTER_ERROR_CODES);
const MAX_PDF_POLLS = 35;
const PDF_POLL_INTERVAL_MS = 1200;
const READY_LINK_REFRESH_MS = 4 * 60_000;

function readCampLetterErrorCode(error: unknown): AdminCampLetterErrorCode | null {
  if (error instanceof HttpError && error.code !== undefined && ERROR_CODE_SET.has(error.code)) {
    return error.code as AdminCampLetterErrorCode;
  }

  return null;
}

export interface PrintBatchInput {
  readonly mode: CampLetterPrintMode;
  readonly letterIds?: string[];
  readonly markPrinted: boolean;
}

export function useCampLettersAdminPage() {
  const { t } = useTranslation('campLetters');
  const queryClient = useQueryClient();
  const { isSignedOut, isLoading: isMembershipLoading, membership } = useCurrentMembership();
  const { turnusId, turnusy, isPending: isTurnusPending } = useSelectedTurnus();

  const organisationId = membership?.organisation.id ?? '';
  const canRead = membershipAllows(membership, 'registrations', 'read');
  const canWrite = membershipAllows(membership, 'registrations', 'write');
  const selectedTurnus = turnusy.find((item) => item.id === turnusId);
  const isModuleEnabled = selectedTurnus?.hasCampLetters === true;

  const [syncedTurnusId, setSyncedTurnusId] = useState<string | null>(turnusId);
  const [queue, setQueue] = useState<CampLetterQueue>('due_today');
  const [declineTarget, setDeclineTarget] = useState<AdminCampLetter | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);

  if (turnusId !== syncedTurnusId) {
    setSyncedTurnusId(turnusId);
    setQueue('due_today');
    setDeclineTarget(null);
    setActionError(null);
    setActiveJobId(null);
  }

  const lettersQuery = useAdminTurnusCampLettersQuery(
    organisationId,
    turnusId,
    queue,
    canRead && turnusId !== null && isModuleEnabled,
  );
  const declineMutation = useDeclineCampLetterMutation(organisationId, turnusId ?? '');
  const restoreMutation = useRestoreCampLetterMutation(organisationId, turnusId ?? '');

  const translateError = (error: unknown) => {
    const code = readCampLetterErrorCode(error);

    return code === null ? t('errors.unexpected') : t(`errors.${code}`);
  };

  const printMutation = useMutation({
    mutationFn: (input: PrintBatchInput) => {
      if (turnusId === null) {
        throw new Error('No Turnus selected');
      }

      return campLettersAdminService.requestPrintBatch(organisationId, turnusId, input);
    },
    onSuccess: (created, variables) => {
      setActionError(null);
      setActiveJobId(created.id);

      if (variables.markPrinted && turnusId !== null) {
        void queryClient.invalidateQueries({ queryKey: campLettersKeys.all(organisationId, turnusId) });
      }
    },
    onError: (error: unknown) => {
      setActionError(translateError(error));
    },
  });

  const jobQueryKey = ['pdf-job', 'camp-letters-batch', organisationId, turnusId ?? '', activeJobId ?? ''] as const;
  const pollCount = queryClient.getQueryState(jobQueryKey)?.dataUpdateCount ?? 0;
  const jobQuery = useQuery({
    queryKey: jobQueryKey,
    queryFn:
      activeJobId === null
        ? skipToken
        : ({ signal }) => pdfJobsService.getAdminJob(organisationId, activeJobId, signal),
    refetchInterval: ({ state }) => {
      if (state.data?.status === 'ready') {
        return READY_LINK_REFRESH_MS;
      }

      if (state.data?.status === 'failed' || state.data?.status === 'expired') {
        return false;
      }

      return state.dataUpdateCount < MAX_PDF_POLLS ? PDF_POLL_INTERVAL_MS : false;
    },
    staleTime: 0,
  });

  const job = jobQuery.data ?? (activeJobId === null ? null : (printMutation.data ?? null));
  const jobStatus = job?.status ?? null;
  const jobFile = jobStatus === 'ready' ? (job?.file ?? null) : null;
  const jobGaveUp = jobStatus === 'pending' && pollCount >= MAX_PDF_POLLS;
  const isPrintWorking =
    printMutation.isPending || (activeJobId !== null && jobStatus === 'pending' && !jobQuery.isError && !jobGaveUp);
  const isPrintFailed = jobQuery.isError || jobStatus === 'failed';
  const isPrintExpired = jobStatus === 'expired';

  const triggerPrint = (input: PrintBatchInput) => {
    setActionError(null);
    setActiveJobId(null);
    printMutation.mutate(input);
  };

  const handleDeclineConfirm = async (reason: string | null) => {
    if (declineTarget === null) {
      return;
    }

    setActionError(null);

    try {
      await declineMutation.mutateAsync({ id: declineTarget.id, reason });
      setDeclineTarget(null);
    } catch (error: unknown) {
      setActionError(translateError(error));
    }
  };

  const handleRestore = async (id: string) => {
    setActionError(null);

    try {
      await restoreMutation.mutateAsync(id);
    } catch (error: unknown) {
      setActionError(translateError(error));
    }
  };

  return {
    isSignedOut,
    isLoading: isMembershipLoading || isTurnusPending,
    organisationId,
    canRead,
    canWrite,
    turnusId,
    selectedTurnus,
    isModuleEnabled,
    queue,
    setQueue: (next: CampLetterQueue) => {
      setActionError(null);
      setQueue(next);
    },
    lettersQuery,
    declineTarget,
    openDecline: (letter: AdminCampLetter) => {
      setActionError(null);
      setDeclineTarget(letter);
    },
    closeDecline: () => setDeclineTarget(null),
    handleDeclineConfirm,
    isDeclining: declineMutation.isPending,
    handleRestore,
    isRestoring: restoreMutation.isPending,
    actionError,
    triggerPrint,
    activePrint: {
      hasActive: activeJobId !== null || printMutation.isPending,
      file: jobFile,
      isWorking: isPrintWorking,
      isFailed: isPrintFailed,
      isExpired: isPrintExpired,
      gaveUp: jobGaveUp,
    },
  };
}
