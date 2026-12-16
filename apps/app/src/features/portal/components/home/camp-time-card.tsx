import { MailIcon, PhoneIcon, TentIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { GuardianRegistration } from '@repo/schema/portal';

import { IconTile } from '@/components/icon-tile';
import { buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { CampTimeHealthIncidents } from '@/features/portal/components/home/shared-health-incidents';

interface CampTimeCardProps {
  registration: GuardianRegistration;
  day: number;
  totalDays: number;
}

// Shown at the top of Portal Home while a Turnus is running (startDate..endDate in Europe/Prague):
// day progress, mount point for Camp letters (117) and shared Health incidents (113), and quick contacts.
export function CampTimeCard({ registration, day, totalDays }: CampTimeCardProps) {
  const { t } = useTranslation('portal');

  return (
    <Card className="gap-4">
      <div className="flex items-center gap-3.5">
        <IconTile tone="brand">
          <TentIcon />
        </IconTile>
        <h3 className="text-heading min-w-0 flex-1">{t('campTime.title', { day, total: totalDays })}</h3>
      </div>
      <Progress value={day / totalDays} label={t('campTime.progress', { day, total: totalDays })} className="h-2" />
      <CampTimeHealthIncidents registration={registration} />
      <div className="flex flex-wrap gap-2 pt-0.5">
        {registration.camp.contactPhone === null ? null : (
          <a
            href={`tel:${registration.camp.contactPhone}`}
            className={buttonVariants({ variant: 'outline', size: 'sm', className: 'h-11 px-4' })}
          >
            <PhoneIcon aria-hidden="true" />
            {t('callCamp')}
          </a>
        )}
        <a
          href={`mailto:${registration.camp.contactEmail}`}
          className={buttonVariants({ variant: 'outline', size: 'sm', className: 'h-11 px-4' })}
        >
          <MailIcon aria-hidden="true" />
          {t('writeCamp')}
        </a>
      </div>
    </Card>
  );
}
