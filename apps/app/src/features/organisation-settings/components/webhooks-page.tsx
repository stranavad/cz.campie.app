import { LockIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { PageSkeleton } from '@/components/page-skeleton';
import { Alert } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import { LoginRedirect } from '@/core/account';
import { useWebhooksPage } from '@/features/organisation-settings/components/use-webhooks-page.hook';
import { WebhooksSection } from '@/features/organisation-settings/components/webhooks-section/webhooks-section';

// Dedicated scoped Webhooks page for Platform operators under an allowWebhooks Support grant (and Owners).
export function WebhooksPage() {
  const { t } = useTranslation('webhooks');
  const page = useWebhooksPage();

  if (page.isSignedOut) {
    return <LoginRedirect />;
  }

  if (page.isLoading) {
    return (
      <PageSkeleton className="gap-6">
        <Skeleton className="h-10 w-52" />
        <Skeleton className="h-64 rounded-3xl" />
      </PageSkeleton>
    );
  }

  if (page.noAccess) {
    return <EmptyState icon={<LockIcon />} title={t('noAccess')} />;
  }

  if (page.isError) {
    return <Alert variant="danger">{t('loadError')}</Alert>;
  }

  return (
    <>
      <PageHeader title={t('pageTitle')} description={t('pageIntro')} />
      <WebhooksSection
        key={page.organisationId}
        organisationId={page.organisationId}
        organisationStatus={page.organisationStatus}
        canWrite={page.canWrite}
        canUseFull={page.canUseFull}
        canReadCamps={page.canReadCamps}
        canOpenAuditLog={page.canOpenAuditLog}
      />
    </>
  );
}
