import { useTranslation } from 'react-i18next';

import { PageSkeleton } from '@/components/page-skeleton';
import { Alert } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import { useGuardianEditQuery, useGuardianRegistrationsQuery } from '@/features/portal/api/portal.queries';
import { EditForm } from '@/features/portal/components/edit/edit-form';
import { SharedHealthIncidentsCard } from '@/features/portal/components/home/shared-health-incidents';
import { PortalBackHeader } from '@/features/portal/components/shared/portal-back-header';
import { PortalColumn } from '@/features/portal/components/shared/portal-column';
import { PortalLoginRedirect } from '@/features/portal/components/shared/portal-login-redirect';
import { HttpError } from '@/lib/api';

interface EditPageProps {
  registrationId: string;
}

// What a guardian may change on a Registration until the camp's lock date, and what they only see.
export function EditPage({ registrationId }: EditPageProps) {
  const { t } = useTranslation('portal');
  const edit = useGuardianEditQuery(registrationId);
  const registrations = useGuardianRegistrationsQuery();
  const registration = registrations.data?.registrations.find(({ id }) => id === registrationId);

  if (edit.error instanceof HttpError && edit.error.status === 401) {
    return <PortalLoginRedirect />;
  }

  if (edit.isPending) {
    return (
      <PortalColumn className="gap-4">
        <PortalBackHeader title={t('edit.title')} />
        <PageSkeleton className="gap-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Skeleton className="h-56 rounded-3xl" />
            <Skeleton className="h-56 rounded-3xl" />
          </div>
        </PageSkeleton>
      </PortalColumn>
    );
  }

  return (
    <PortalColumn className="gap-4">
      <PortalBackHeader title={t('edit.title')} />
      {edit.data === undefined ? (
        <Alert variant="danger" role="alert">
          {t('error')}
        </Alert>
      ) : (
        <>
          {registration === undefined ? null : <SharedHealthIncidentsCard registration={registration} />}
          <EditForm registrationId={registrationId} edit={edit.data} />
        </>
      )}
    </PortalColumn>
  );
}
