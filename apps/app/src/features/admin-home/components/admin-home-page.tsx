import { Link } from '@tanstack/react-router';
import { LayoutDashboardIcon, PlusIcon, ShieldCheckIcon, UserRoundXIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { PageSkeleton } from '@/components/page-skeleton';
import { Alert } from '@/components/ui/alert';
import { buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { LoginRedirect } from '@/core/account';
import { useTurnusOptionLabel } from '@/core/selected-turnus';
import { OccupancyHero } from '@/features/admin-home/components/occupancy-hero';
import { OrganisationStatusNotice } from '@/features/admin-home/components/organisation-status-notice';
import { RecentRegistrations } from '@/features/admin-home/components/recent-registrations';
import { SeasonalChecklist } from '@/features/admin-home/components/seasonal-checklist';
import { SetupSteps } from '@/features/admin-home/components/setup-steps';
import { SpecialistHomeCard } from '@/features/admin-home/components/specialist-home-card';
import { TurnusyOccupancy } from '@/features/admin-home/components/turnusy-occupancy';
import { useAdminHome } from '@/features/admin-home/components/use-admin-home.hook';
import { WaitingList } from '@/features/admin-home/components/waiting-list';

// The admin's start of the day: what a new Organisation has yet to set up, how full the Selected Turnus
// is, what waits for them, the newest Registrations, and every Turnus.
export function AdminHomePage() {
  const { t } = useTranslation('adminHome');
  const page = useAdminHome();
  const turnusLabel = useTurnusOptionLabel();

  if (page.isLoading) {
    return (
      <PageSkeleton className="gap-6">
        <Skeleton className="h-10 w-56" />
        <Skeleton className="h-44 rounded-3xl" />
        <div className="grid gap-6 lg:grid-cols-5">
          <Skeleton className="h-64 rounded-3xl lg:col-span-3" />
          <Skeleton className="h-64 rounded-3xl lg:col-span-2" />
        </div>
      </PageSkeleton>
    );
  }

  if (page.isSignedOut) {
    return <LoginRedirect />;
  }

  // The Platform operator usually belongs to no Organisation; the console is their home.
  if (page.hasNoMembership) {
    return (
      <>
        <PageHeader title={t('title')} />
        {page.isOperator ? (
          <EmptyState
            icon={<ShieldCheckIcon />}
            title={t('operator')}
            action={
              <Link to="/platform/konzole" className={buttonVariants()}>
                {t('openConsole')}
              </Link>
            }
          />
        ) : (
          <EmptyState icon={<UserRoundXIcon />} title={t('noMembership')} />
        )}
      </>
    );
  }

  if (page.isError || page.organisation === undefined) {
    return <Alert variant="danger">{t('error')}</Alert>;
  }

  return (
    <>
      <PageHeader
        title={page.greetingName === null ? t('title') : t('greeting', { name: page.greetingName })}
        description={page.selectedTurnus === undefined ? undefined : turnusLabel(page.selectedTurnus)}
        actions={
          page.canWrite && page.turnus !== undefined ? (
            <Link to="/platform/prihlasky/nova" className={buttonVariants()}>
              <PlusIcon aria-hidden="true" />
              {t('newRegistration')}
            </Link>
          ) : undefined
        }
      />
      <OrganisationStatusNotice organisation={page.organisation} hidePending={page.showSetupGuide} />
      {page.canReadCamps ? (
        <>
          <SetupSteps organisation={page.organisation} isOwner={page.isOwner} />
          <SeasonalChecklist
            organisationId={page.organisation.id}
            isOwner={page.isOwner}
            canWriteCamps={page.canWriteCamps}
          />
        </>
      ) : null}
      {page.turnus !== undefined ? (
        <>
          <OccupancyHero organisationId={page.organisationId} turnus={page.turnus} />
          <div className="grid items-start gap-6 lg:grid-cols-5">
            <div className="min-w-0 lg:col-span-3">
              <WaitingList organisationId={page.organisationId} turnusId={page.turnus.id} canWrite={page.canWrite} />
            </div>
            <div className="min-w-0 lg:col-span-2">
              <RecentRegistrations organisationId={page.organisationId} />
            </div>
          </div>
        </>
      ) : page.canReadRegistrations ? (
        <RecentRegistrations organisationId={page.organisationId} />
      ) : null}
      {page.canReadCamps ? (
        <TurnusyOccupancy organisationId={page.organisationId} heroTurnusId={page.turnus?.id} />
      ) : null}
      {!page.canReadRegistrations && page.specialistAreas.length > 0 ? (
        <SpecialistHomeCard
          areas={page.specialistAreas}
          turnus={page.selectedTurnus}
          isTurnusPending={page.isTurnusPending}
        />
      ) : null}
      {page.hasNothingToShow ? <EmptyState icon={<LayoutDashboardIcon />} title={t('nothing')} /> : null}
    </>
  );
}
