import { ClockIcon, OctagonPauseIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Account } from '@repo/schema/admins';

import { IconTile } from '@/components/icon-tile';
import { config } from '@/config';
import { cn } from '@/lib/utils';

interface OrganisationStatusNoticeProps {
  organisation: Account['memberships'][number]['organisation'];
  // When the Wave 1 setup guide is visible, it incorporates the pending notice so the two do not stack.
  hidePending?: boolean;
}

const LOOKS = {
  pending: { panel: 'border border-border bg-warning/25 text-foreground', tone: 'warning', icon: ClockIcon },
  suspended: { panel: 'bg-danger text-danger-foreground', tone: 'danger', icon: OctagonPauseIcon },
} as const;

// What the Organisation's status means for the Owner: waiting for the operator, or suspended.
export function OrganisationStatusNotice({ organisation, hidePending = false }: OrganisationStatusNoticeProps) {
  const { t } = useTranslation('adminHome');
  const { status, displayName } = organisation;

  // A live Organisation needs no notice; a pending one with an active setup guide shows it unified there.
  if (status === 'approved' || (status === 'pending' && hidePending)) {
    return null;
  }

  const { panel, tone, icon: Icon } = LOOKS[status];

  return (
    <section className={cn('flex flex-wrap items-start gap-4 rounded-3xl p-5 sm:p-7', panel)}>
      <IconTile tone={tone} className="bg-card">
        <Icon />
      </IconTile>
      <div className="flex min-w-0 flex-[1_1_16rem] flex-col gap-1">
        <h2 className="text-heading">{t(`${status}.title`)}</h2>
        <p>{t(`${status}.description`, { name: displayName })}</p>
        {status === 'pending' ? (
          <p className="text-sm break-words">
            {t('pending.address', { address: `${organisation.subdomain}.${config.platformDomain}` })}
          </p>
        ) : null}
      </div>
    </section>
  );
}
