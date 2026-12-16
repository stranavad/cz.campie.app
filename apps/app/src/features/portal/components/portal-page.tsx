import { InboxIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/empty-state';
import { PageSkeleton } from '@/components/page-skeleton';
import { Alert } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import { ArchivedRegistrations } from '@/features/portal/components/home/archived-registrations';
import { RegistrationCard } from '@/features/portal/components/home/registration-card';
import { usePortalPage } from '@/features/portal/components/home/use-portal-page.hook';
import { PortalColumn } from '@/features/portal/components/shared/portal-column';
import { PortalLoginRedirect } from '@/features/portal/components/shared/portal-login-redirect';

// The signed-in guardian's Registrations in the subdomain's Organisation, active ones prominent and past
// seasons collapsed into an archive accordion. Signing out sits in the shell's header.
export function PortalPage() {
  const { t } = useTranslation('portal');
  const { portal, now, active, archived, isSignedOut, greetingName } = usePortalPage();

  if (isSignedOut) {
    return <PortalLoginRedirect />;
  }

  if (portal.isPending) {
    return (
      <PortalColumn className="gap-4">
        <PageSkeleton className="gap-4">
          <Skeleton className="mt-3 h-10 w-52" />
          <Skeleton className="h-44 rounded-3xl" />
          <Skeleton className="h-36 rounded-3xl" />
        </PageSkeleton>
      </PortalColumn>
    );
  }

  return (
    <PortalColumn className="gap-8">
      <h1 className="text-title -mb-3 px-1 pt-3">
        {greetingName === null ? t('title') : t('greeting', { name: greetingName })}
      </h1>
      {portal.isError ? (
        <Alert variant="danger" role="alert">
          {t('error')}
        </Alert>
      ) : null}
      {portal.data?.registrations.length === 0 ? <EmptyState icon={<InboxIcon />} title={t('none')} /> : null}
      {active.map((registration) => (
        <RegistrationCard key={registration.id} registration={registration} now={now} />
      ))}
      <ArchivedRegistrations registrations={archived} />
    </PortalColumn>
  );
}
