import { Columns3Icon, LayoutGridIcon, LockIcon, PlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { czechDate } from '@repo/schema/shared';

import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SegmentedControl, SegmentedControlItem } from '@/components/ui/segmented-control';
import { Skeleton } from '@/components/ui/skeleton';
import { LoginRedirect } from '@/core/account';
import { OddilyBoardContent } from '@/features/oddily/components/oddily-board-content';
import { useOddilyPage } from '@/features/oddily/components/use-oddily-page.hook';

export function OddilyPage() {
  const { t } = useTranslation('oddily');
  const page = useOddilyPage();

  if (page.isSignedOut) {
    return <LoginRedirect />;
  }

  if (page.isLoading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-10 w-48" />
        <div className="flex gap-3 overflow-hidden">
          <Skeleton className="h-72 w-64 shrink-0 rounded-3xl" />
          <Skeleton className="h-72 w-64 shrink-0 rounded-3xl" />
          <Skeleton className="h-72 w-64 shrink-0 rounded-3xl" />
        </div>
      </div>
    );
  }

  if (!page.canRead) {
    return <EmptyState icon={<LockIcon />} title={t('noAccess')} />;
  }

  if (page.turnusId === null) {
    return <EmptyState icon={<Columns3Icon />} title={t('noTurnusy')} description={t('noTurnusyDescription')} />;
  }

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <PageHeader
        title={t('title')}
        description={
          page.selectedTurnus === undefined
            ? undefined
            : t('subtitle', {
                camp: page.selectedTurnus.campName,
                turnus: page.selectedTurnus.name,
                start: czechDate(page.selectedTurnus.startDate),
              })
        }
        actions={
          page.isModuleEnabled ? (
            <div className="flex flex-wrap items-center gap-2">
              {page.friendSummary !== null && page.friendSummary.total > 0 ? (
                <Badge variant={page.friendSummary.apart === 0 ? 'success' : 'warning'}>
                  {t('friendSummary', {
                    together: page.friendSummary.together,
                    total: page.friendSummary.total,
                  })}
                </Badge>
              ) : null}
              <SegmentedControl aria-label={t('viewMode.label')} className="hidden md:flex">
                <SegmentedControlItem selected={page.viewMode === 'grid'} onClick={() => page.setViewMode('grid')}>
                  <LayoutGridIcon aria-hidden="true" className="size-4" />
                  {t('viewMode.grid')}
                </SegmentedControlItem>
                <SegmentedControlItem selected={page.viewMode === 'board'} onClick={() => page.setViewMode('board')}>
                  <Columns3Icon aria-hidden="true" className="size-4" />
                  {t('viewMode.board')}
                </SegmentedControlItem>
              </SegmentedControl>
              {page.canWrite ? (
                <Button type="button" onClick={page.openCreate}>
                  <PlusIcon aria-hidden="true" className="size-4" />
                  {t('createOddil')}
                </Button>
              ) : null}
            </div>
          ) : undefined
        }
      />

      {!page.isModuleEnabled ? (
        <EmptyState
          icon={<Columns3Icon />}
          title={t('notices.moduleDisabledTitle')}
          description={t('notices.moduleDisabled')}
        />
      ) : page.boardQuery.isPending ? (
        <div className="flex gap-3 overflow-hidden">
          <Skeleton className="h-72 w-64 shrink-0 rounded-3xl" />
          <Skeleton className="h-72 w-64 shrink-0 rounded-3xl" />
          <Skeleton className="h-72 w-64 shrink-0 rounded-3xl" />
        </div>
      ) : page.boardQuery.isError || page.board === undefined || page.index === null ? (
        <Alert variant="danger" role="alert">
          {t('loadError')}
        </Alert>
      ) : (
        <OddilyBoardContent page={page} board={page.board} index={page.index} turnusId={page.turnusId} />
      )}
    </div>
  );
}
