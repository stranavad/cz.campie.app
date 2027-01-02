import { Link } from '@tanstack/react-router';
import { ChevronLeftIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { BackHeader } from '@/components/back-header';
import { PageSkeleton } from '@/components/page-skeleton';
import { Alert } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import { PrivacyNoticeText } from '@/core/privacy-notice';
import { usePublicPrivacyNoticeQuery } from '@/features/camp-pages/api/camp-pages.queries';
import { HttpError } from '@/lib/api';

interface PrivacyNoticePageProps {
  campSlug: string;
}

// How a Camp processes personal data, for its guardians to read before they fill in the form and later.
export function PrivacyNoticePage({ campSlug }: PrivacyNoticePageProps) {
  const { t } = useTranslation('privacyNotice');
  const { data: notice, isPending, error } = usePublicPrivacyNoticeQuery(campSlug);

  if (isPending) {
    return (
      <PageSkeleton className="gap-4 py-4">
        <Skeleton className="h-12 w-full rounded-2xl" />
        <Skeleton className="h-64 rounded-3xl" />
      </PageSkeleton>
    );
  }

  if (notice === undefined) {
    const isMissing = error instanceof HttpError && error.status === 404;

    return (
      <Alert variant={isMissing ? 'info' : 'danger'} role={isMissing ? undefined : 'alert'} className="my-8">
        {isMissing ? t('notFound') : t('loadFailed')}
      </Alert>
    );
  }

  return (
    <div className="flex flex-col gap-4 pb-8">
      <BackHeader
        isHeading
        back={(className) => (
          <Link to="/organisation/$campSlug" params={{ campSlug }} className={className} aria-label={t('back')}>
            <ChevronLeftIcon aria-hidden="true" />
          </Link>
        )}
        title={t('title')}
        subtitle={notice.campName}
      />
      <PrivacyNoticeText notice={notice} />
    </div>
  );
}
