import { MailIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { czechDate } from '@repo/schema/shared';

import { EmptyState } from '@/components/empty-state';
import { IconTile } from '@/components/icon-tile';
import { PageSkeleton } from '@/components/page-skeleton';
import { Alert, AlertContent } from '@/components/ui/alert';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { brandAttributes } from '@/core/branding';
import { CampLetterComposer } from '@/features/portal/components/camp-letters/camp-letter-composer';
import { CampLetterList } from '@/features/portal/components/camp-letters/camp-letter-list';
import { useShareLinkCampLettersPage } from '@/features/portal/components/camp-letters/use-share-link-camp-letters-page.hook';
import { PortalColumn } from '@/features/portal/components/shared/portal-column';
import { HttpError } from '@/lib/api';

interface ShareLinkCampLettersPageProps {
  token: string;
}

export function ShareLinkCampLettersPage({ token }: ShareLinkCampLettersPageProps) {
  const { t } = useTranslation('portal');
  const page = useShareLinkCampLettersPage(token);
  const { query } = page;

  if (query.isPending) {
    return (
      <PortalColumn className="gap-4 py-6">
        <PageSkeleton className="gap-4">
          <Skeleton className="h-24 rounded-3xl" />
          <Skeleton className="h-64 rounded-3xl" />
        </PageSkeleton>
      </PortalColumn>
    );
  }

  if (query.isError) {
    const isGone = query.error instanceof HttpError && query.error.status === 410;
    const isNotFound = query.error instanceof HttpError && query.error.status === 404;

    if (isGone || isNotFound) {
      return (
        <PortalColumn className="py-8">
          <EmptyState
            icon={<MailIcon />}
            title={t(isGone ? 'campLetters.publicPage.closedTitle' : 'campLetters.publicPage.notFoundTitle')}
            description={t(
              isGone ? 'campLetters.publicPage.closedDescription' : 'campLetters.publicPage.notFoundDescription',
            )}
          />
        </PortalColumn>
      );
    }

    return (
      <PortalColumn className="py-8">
        <Alert variant="danger" role="alert">
          <AlertContent>{t('error')}</AlertContent>
        </Alert>
      </PortalColumn>
    );
  }

  const data = query.data;
  const dates = t('dates', { start: czechDate(data.turnus.startDate), end: czechDate(data.turnus.endDate) });

  return (
    <PortalColumn className="gap-4 py-6" {...brandAttributes(data.camp.accentColour)}>
      <Card className="flex-row items-center gap-4">
        {data.camp.logoUrl === null ? (
          <IconTile tone="brand">
            <MailIcon />
          </IconTile>
        ) : (
          <div className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border-subtle bg-logo-plate p-1.5">
            <img src={data.camp.logoUrl} alt={data.camp.name} className="max-h-full max-w-full object-contain" />
          </div>
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h1 className="text-card-title text-foreground">
            {t('campLetters.publicPage.title', { name: data.participant.firstName })}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t('campLetters.publicPage.subtitle', {
              camp: data.camp.name,
              turnus: data.turnus.name,
              dates,
            })}
          </p>
        </div>
      </Card>

      <CampLetterComposer
        key={page.editingLetter?.id ?? 'new'}
        campName={data.camp.name}
        participantFirstName={data.participant.firstName}
        turnus={data.turnus}
        takenDates={data.takenDates}
        dailyLimit={data.dailyLimit}
        now={page.now}
        editingLetter={page.editingLetter}
        requireRelativeIdentity={true}
        defaultWriterEmail={page.lastWriterEmail}
        onSubmit={page.saveLetter}
        onCancelEdit={() => page.setEditingLetter(null)}
      />

      <CampLetterList
        letters={data.ownLetters}
        canModify={true}
        privacyNote={t('campLetters.publicPage.cookieNote')}
        columns={2}
        onEdit={page.setEditingLetter}
        onDelete={page.removeLetter}
      />
    </PortalColumn>
  );
}
