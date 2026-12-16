import { LockIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/empty-state';
import { PageSkeleton } from '@/components/page-skeleton';
import { Alert } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import { LoginRedirect } from '@/core/account';
import { CampSettingsHeader } from '@/features/camps/components/camp-settings/camp-settings-header';
import { CampSettingsSection } from '@/features/camps/components/camp-settings/camp-settings-section';
import type { CampSettingsSection as Section } from '@/features/camps/components/camp-settings/camp-settings-section.constant';
import { CampSettingsTabs } from '@/features/camps/components/camp-settings/camp-settings-tabs';
import { CreateCampForm } from '@/features/camps/components/create-camp-form/create-camp-form';
import { useCampsPage } from '@/features/camps/components/use-camps-page.hook';

interface CampsPageProps {
  campId: string | undefined;
  section: Section;
  openStarter?: boolean;
}

// The Camps' settings, one Camp at a time, split into tabs: identity and modules, branding, Turnusy, the
// registration form, e-mails, discounts, Consents and documents.
export function CampsPage({ campId, section, openStarter = false }: CampsPageProps) {
  const { t } = useTranslation('camps');
  const page = useCampsPage(campId);

  if (page.isSignedOut) {
    return <LoginRedirect />;
  }

  if (page.isLoading) {
    return (
      <PageSkeleton>
        <Skeleton className="h-10 w-56" />
        <Skeleton className="h-11 w-full rounded-full" />
        <Skeleton className="h-64 rounded-3xl" />
      </PageSkeleton>
    );
  }

  if (page.hasNoAccess) {
    return <EmptyState icon={<LockIcon />} title={t('noAccess')} />;
  }

  if (page.isError || page.selected === undefined) {
    return <Alert variant="danger">{t('error')}</Alert>;
  }

  return (
    <>
      <div className="flex flex-col gap-4">
        <CampSettingsHeader
          organisationId={page.organisationId}
          camps={page.camps}
          selected={page.selected}
          section={section}
          canWrite={page.canWrite}
          isCreating={page.isCreating}
          onCreate={page.startCreating}
        />
        <CampSettingsTabs organisationId={page.organisationId} campId={page.selected.id} section={section} />
      </div>
      {page.canWrite && page.isCreating ? (
        <CreateCampForm organisationId={page.organisationId} onClose={page.stopCreating} />
      ) : null}
      {/* Keyed by the Camp, so switching Camps starts its forms afresh. */}
      <CampSettingsSection
        key={page.selected.id}
        section={section}
        organisationId={page.organisationId}
        camp={page.selected}
        canWrite={page.canWrite}
        isOwner={page.isOwner}
        openStarter={openStarter}
      />
    </>
  );
}
