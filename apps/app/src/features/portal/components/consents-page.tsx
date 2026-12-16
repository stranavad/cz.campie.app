import { FileSignatureIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/empty-state';
import { PageSkeleton } from '@/components/page-skeleton';
import { Alert } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import { ConsentRow } from '@/features/portal/components/consents/consent-row';
import { useConsentsPage } from '@/features/portal/components/consents/use-consents-page.hook';
import { ParticipantSwitch } from '@/features/portal/components/shared/participant-switch';
import { PortalBackHeader } from '@/features/portal/components/shared/portal-back-header';
import { PortalColumn } from '@/features/portal/components/shared/portal-column';
import { PortalLoginRedirect } from '@/features/portal/components/shared/portal-login-redirect';
import { HttpError } from '@/lib/api';

interface ConsentsPageProps {
  registrationId: string;
  participantId?: string;
}

// The Consents of a Registration's children: the one to sign next open, the rest as rows.
export function ConsentsPage({ registrationId, participantId }: ConsentsPageProps) {
  const { t } = useTranslation('portal');
  const page = useConsentsPage(registrationId, participantId);
  const { consents, selected } = page;

  if (consents.error instanceof HttpError && consents.error.status === 401) {
    return <PortalLoginRedirect />;
  }

  if (consents.isPending) {
    return (
      <PortalColumn className="gap-3">
        <PortalBackHeader title={t('consents.title')} />
        <PageSkeleton className="gap-3">
          <Skeleton className="h-52 rounded-3xl" />
          <Skeleton className="h-24 rounded-3xl" />
        </PageSkeleton>
      </PortalColumn>
    );
  }

  return (
    <PortalColumn className="gap-3">
      <PortalBackHeader
        title={t('consents.title')}
        subtitle={
          selected === undefined ? undefined : t('participant', { first: selected.firstName, last: selected.lastName })
        }
      />
      {consents.isError ? (
        <Alert variant="danger" role="alert">
          {t('error')}
        </Alert>
      ) : null}
      <ParticipantSwitch participants={page.switchParticipants} selectedId={selected?.id} onSelect={page.select} />
      {consents.isSuccess && (selected === undefined || selected.consents.length === 0) ? (
        <EmptyState icon={<FileSignatureIcon />} title={t('consents.none')} />
      ) : null}
      {selected?.consents.map((consent) => (
        <ConsentRow
          key={`${selected.id}-${consent.consentId}`}
          registrationId={registrationId}
          participantId={selected.id}
          consent={consent}
          isOpen={page.isOpen(consent.consentId)}
          onOpen={() => page.open(selected.id, consent.consentId)}
        />
      ))}
    </PortalColumn>
  );
}
