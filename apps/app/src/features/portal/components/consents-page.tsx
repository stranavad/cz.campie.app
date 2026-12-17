import { FileSignatureIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/empty-state';
import { PageSkeleton } from '@/components/page-skeleton';
import { Alert } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import { ConsentDetailCard, ConsentRow } from '@/features/portal/components/consents/consent-row';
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

// The Consents of a Registration's children: with one Consent, a single comfortable reading card; with
// several, a sticky left list beside the opened Consent on desktop (and stacked on mobile).
export function ConsentsPage({ registrationId, participantId }: ConsentsPageProps) {
  const { t } = useTranslation('portal');
  const { consents, selected, detailRef, select, switchParticipants, isOpen, open } = useConsentsPage(
    registrationId,
    participantId,
  );

  if (consents.error instanceof HttpError && consents.error.status === 401) {
    return <PortalLoginRedirect />;
  }

  if (consents.isPending) {
    return (
      <PortalColumn className="gap-4">
        <PortalBackHeader title={t('consents.title')} />
        <PageSkeleton className="gap-4">
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:gap-6">
            <Skeleton className="h-36 rounded-3xl" />
            <Skeleton className="h-72 rounded-3xl" />
          </div>
        </PageSkeleton>
      </PortalColumn>
    );
  }

  const activeConsent = selected?.consents.find((consent) => isOpen(consent.consentId));
  const hasMultiple = (selected?.consents.length ?? 0) >= 2;

  return (
    <PortalColumn className="gap-4">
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
      <ParticipantSwitch participants={switchParticipants} selectedId={selected?.id} onSelect={select} />
      {consents.isSuccess && (selected === undefined || selected.consents.length === 0) ? (
        <EmptyState icon={<FileSignatureIcon />} title={t('consents.none')} />
      ) : null}
      {selected !== undefined && activeConsent !== undefined ? (
        hasMultiple ? (
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:gap-6">
            <div className="flex min-w-0 flex-col gap-2.5 lg:sticky lg:top-6">
              {selected.consents.map((consent) => (
                <ConsentRow
                  key={`${selected.id}-${consent.consentId}`}
                  consent={consent}
                  isSelected={isOpen(consent.consentId)}
                  onOpen={() => open(selected.id, consent.consentId)}
                />
              ))}
            </div>
            <div ref={detailRef} className="min-w-0 scroll-mt-4">
              <ConsentDetailCard registrationId={registrationId} participantId={selected.id} consent={activeConsent} />
            </div>
          </div>
        ) : (
          <div className="max-w-3xl">
            <ConsentDetailCard registrationId={registrationId} participantId={selected.id} consent={activeConsent} />
          </div>
        )
      ) : null}
    </PortalColumn>
  );
}
