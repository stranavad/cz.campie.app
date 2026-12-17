import { LockIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { PageSkeleton } from '@/components/page-skeleton';
import { SettingsSection } from '@/components/settings-section';
import { Alert } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import { LoginRedirect } from '@/core/account';
import { LogoField } from '@/core/branding';
import { ApiKeysSection } from '@/features/organisation-settings/components/api-keys-section/api-keys-section';
import { BrandingForm } from '@/features/organisation-settings/components/branding-form/branding-form';
import { FullExportSection } from '@/features/organisation-settings/components/full-export-section/full-export-section';
import { IdentityForm } from '@/features/organisation-settings/components/identity-form/identity-form';
import { PaymentsSection } from '@/features/organisation-settings/components/payments-section/payments-section';
import { SupportAccessSection } from '@/features/organisation-settings/components/support-access-section/support-access-section';
import { TwoStepSection } from '@/features/organisation-settings/components/two-step-section/two-step-section';
import { useOrganisationSettingsPage } from '@/features/organisation-settings/components/use-organisation-settings-page.hook';
import { WebhooksSection } from '@/features/organisation-settings/components/webhooks-section/webhooks-section';

// The Owner's settings of the Organisation: legal identity, branding, payments and security, each section
// saved on its own.
export function OrganisationSettingsPage() {
  const { t } = useTranslation('organisationSettings');
  const page = useOrganisationSettingsPage();

  if (page.isSignedOut) {
    return <LoginRedirect />;
  }

  if (page.isLoading) {
    return (
      <PageSkeleton className="gap-6">
        <Skeleton className="h-10 w-56" />
        <Skeleton className="h-56 rounded-3xl" />
        <Skeleton className="h-56 rounded-3xl" />
      </PageSkeleton>
    );
  }

  if (page.isNotOwner) {
    return <EmptyState icon={<LockIcon />} title={t('notOwner')} />;
  }

  if (page.isError || page.settings === undefined) {
    return <Alert variant="danger">{t('error')}</Alert>;
  }

  return (
    <>
      <PageHeader title={t('title')} description={t('intro')} />
      <IdentityForm organisationId={page.organisationId} settings={page.settings} />
      <SettingsSection title={t('branding.title')} description={t('branding.intro')}>
        <LogoField
          logo={page.settings.logo}
          emptyText={t('logoNone')}
          setLogo={page.setLogo}
          removeLogo={page.removeLogo}
        />
        <BrandingForm organisationId={page.organisationId} settings={page.settings} />
      </SettingsSection>
      <PaymentsSection organisationId={page.organisationId} settings={page.settings} />
      <SettingsSection title={t('security.title')} description={t('security.intro')}>
        <TwoStepSection organisationId={page.organisationId} required={page.settings.totpRequired} />
        <hr className="border-border-subtle" />
        <SupportAccessSection organisationId={page.organisationId} />
      </SettingsSection>
      <ApiKeysSection organisationId={page.organisationId} />
      <WebhooksSection
        key={page.organisationId}
        organisationId={page.organisationId}
        organisationStatus={page.organisationStatus}
        canWrite
        canUseFull
        canReadCamps
        canOpenAuditLog
      />
      <FullExportSection organisationId={page.organisationId} />
    </>
  );
}
