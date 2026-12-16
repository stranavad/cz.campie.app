import { Link } from '@tanstack/react-router';
import { HeartPulseIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { SelectedTurnus } from '@repo/schema/registrations';
import { czechDate } from '@repo/schema/shared';

import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DescriptionItem, DescriptionList } from '@/components/ui/description-list';
import { useSelectedTurnus } from '@/core/selected-turnus';
import type { SpecialistArea } from '@/features/admin-home/components/use-admin-home.hook';

interface SpecialistHomeCardProps {
  areas: readonly SpecialistArea[];
  turnus: SelectedTurnus['turnusy'][number] | undefined;
  isTurnusPending: boolean;
}

// Home summary for specialist roles (Health, Oddíly, Vedoucí) without Registrations read: shows their
// Selected Turnus and accessible areas without financial tiles or registration waiting lists.
export function SpecialistHomeCard({ areas, turnus, isTurnusPending }: SpecialistHomeCardProps) {
  const { t } = useTranslation('adminHome');
  const { hasHealthFeatures } = useSelectedTurnus();
  const canOpenHealth = areas.includes('health') && hasHealthFeatures;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>{t('specialist.title')}</CardTitle>
            <CardDescription>{t('specialist.intro')}</CardDescription>
          </div>
          {canOpenHealth ? (
            <Link to="/platform/zdravotnik" className={buttonVariants({ variant: 'default', size: 'sm' })}>
              <HeartPulseIcon aria-hidden="true" className="size-4" />
              {t('specialist.openHealth')}
            </Link>
          ) : null}
        </div>
      </CardHeader>
      <DescriptionList>
        {isTurnusPending ? null : (
          <DescriptionItem label={t('specialist.selectedTurnus')}>
            {turnus === undefined
              ? t('specialist.noTurnus')
              : t('specialist.turnusValue', {
                  camp: turnus.campName,
                  turnus: turnus.name,
                  start: czechDate(turnus.startDate),
                })}
          </DescriptionItem>
        )}
        <DescriptionItem label={t('specialist.areasLabel')}>
          <span className="flex flex-wrap gap-1.5">
            {areas.map((area) => (
              <Badge key={area} variant="neutral">
                {t(`specialist.areas.${area}`)}
              </Badge>
            ))}
          </span>
        </DescriptionItem>
      </DescriptionList>
    </Card>
  );
}
