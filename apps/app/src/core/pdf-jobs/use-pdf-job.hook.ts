import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import type { GeneratedPdfJob } from '@repo/schema/documents';

const MAX_PDF_POLLS = 35;
const PDF_POLL_INTERVAL_MS = 1200;
// Ready download links last 5 minutes; refresh them every 4 minutes while the 1-hour job stays open.
const READY_LINK_REFRESH_MS = 4 * 60_000;

interface UsePdfJobOptions {
  readonly scopeKey: readonly unknown[];
  readonly start: () => Promise<GeneratedPdfJob>;
  readonly poll: (jobId: string, signal?: AbortSignal) => Promise<GeneratedPdfJob>;
}

// Reusable async PDF job trigger + poller: starts a short-lived job, polls until ready/failed/expired, and
// hands back the 5-minute signed link for a mobile-safe clickable button (never relying on async window.open).
export function usePdfJob({ scopeKey, start, poll }: UsePdfJobOptions) {
  const [jobId, setJobId] = useState<string | null>(null);
  const queryKey = ['pdf-job', ...scopeKey, jobId ?? ''] as const;
  const polls = useQueryClient().getQueryState(queryKey)?.dataUpdateCount ?? 0;
  const trigger = useMutation({
    mutationFn: start,
    onSuccess: (created) => setJobId(created.id),
  });
  const query = useQuery({
    queryKey,
    queryFn: jobId === null ? skipToken : ({ signal }) => poll(jobId, signal),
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

  const job = query.data ?? trigger.data ?? null;
  const status = job?.status ?? null;
  const file = status === 'ready' ? (job?.file ?? null) : null;
  const gaveUp = status === 'pending' && polls >= MAX_PDF_POLLS;
  const isWorking = trigger.isPending || (jobId !== null && status === 'pending' && !query.isError && !gaveUp);
  const isFailed = trigger.isError || query.isError || status === 'failed';
  const isExpired = status === 'expired';

  return {
    request: () => {
      setJobId(null);
      trigger.mutate();
    },
    jobId,
    file,
    isWorking,
    isFailed,
    isExpired,
    gaveUp,
  };
}
