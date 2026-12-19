import { Link } from '@tanstack/react-router';
import { Columns3Icon, HeartPulseIcon, PrinterIcon, StethoscopeIcon, UserCheckIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { SelectedTurnus } from '@repo/schema/registrations';
import { czechDate, pragueDateOf } from '@repo/schema/shared';

import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DescriptionItem, DescriptionList } from '@/components/ui/description-list';
import { useCurrentMembership } from '@/core/account';
import { adminAreaAccess } from '@/core/platform-shell';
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
  const [today] = useState(() => pragueDateOf(new Date()));
  const { membership } = useCurrentMembership();
  const selectedTurnus = useSelectedTurnus();
  const { canOpenHealth, canOpenOddily, canOpenVedouci, canOpenPrintouts } = adminAreaAccess(
    membership,
    selectedTurnus,
  );
  const primaryArea = canOpenOddily ? 'oddily' : canOpenHealth ? 'health' : canOpenVedouci ? 'vedouci' : 'printouts';
  const turnusStarted = turnus !== undefined && today >= turnus.startDate;
  const hasBothHealthTabs = turnus !== undefined && turnus.hasHealthRecords && turnus.hasCampHealthLog;
  const hasHealthLogOnly = turnus !== undefined && turnus.hasCampHealthLog && !turnus.hasHealthRecords;

  return (
    <Card>
      <CardHeader>
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <CardTitle>{t('specialist.title')}</CardTitle>
            <CardDescription>{t('specialist.intro')}</CardDescription>
          </div>
          {canOpenOddily || canOpenHealth || canOpenVedouci || canOpenPrintouts ? (
            <div className="flex flex-wrap items-center gap-2">
              {canOpenOddily ? (
                <Link
                  to="/platform/oddily"
                  className={buttonVariants({ variant: primaryArea === 'oddily' ? 'default' : 'outline', size: 'sm' })}
                >
                  <Columns3Icon aria-hidden="true" className="size-4" />
                  {t('specialist.openOddily')}
                </Link>
              ) : null}
              {canOpenHealth ? (
                hasBothHealthTabs ? (
                  turnusStarted ? (
                    <>
                      <Link
                        to="/platform/zdravotnik"
                        search={{ tab: 'denik' }}
                        className={buttonVariants({
                          variant: primaryArea === 'health' ? 'default' : 'outline',
                          size: 'sm',
                        })}
                      >
                        <StethoscopeIcon aria-hidden="true" className="size-4" />
                        {t('specialist.openHealthLog')}
                      </Link>
                      <Link
                        to="/platform/zdravotnik"
                        search={{ tab: 'listy' }}
                        className={buttonVariants({ variant: 'outline', size: 'sm' })}
                      >
                        <HeartPulseIcon aria-hidden="true" className="size-4" />
                        {t('specialist.healthRecords')}
                      </Link>
                    </>
                  ) : (
                    <>
                      <Link
                        to="/platform/zdravotnik"
                        search={{ tab: 'listy' }}
                        className={buttonVariants({
                          variant: primaryArea === 'health' ? 'default' : 'outline',
                          size: 'sm',
                        })}
                      >
                        <HeartPulseIcon aria-hidden="true" className="size-4" />
                        {t('specialist.openHealthRecords')}
                      </Link>
                      <Link
                        to="/platform/zdravotnik"
                        search={{ tab: 'denik' }}
                        className={buttonVariants({ variant: 'outline', size: 'sm' })}
                      >
                        <StethoscopeIcon aria-hidden="true" className="size-4" />
                        {t('specialist.healthLog')}
                      </Link>
                    </>
                  )
                ) : hasHealthLogOnly ? (
                  <Link
                    to="/platform/zdravotnik"
                    search={{ tab: 'denik' }}
                    className={buttonVariants({
                      variant: primaryArea === 'health' ? 'default' : 'outline',
                      size: 'sm',
                    })}
                  >
                    <StethoscopeIcon aria-hidden="true" className="size-4" />
                    {t('specialist.openHealthLog')}
                  </Link>
                ) : (
                  <Link
                    to="/platform/zdravotnik"
                    className={buttonVariants({
                      variant: primaryArea === 'health' ? 'default' : 'outline',
                      size: 'sm',
                    })}
                  >
                    <HeartPulseIcon aria-hidden="true" className="size-4" />
                    {t('specialist.openHealth')}
                  </Link>
                )
              ) : null}
              {canOpenVedouci ? (
                <Link
                  to="/platform/vedouci"
                  className={buttonVariants({
                    variant: primaryArea === 'vedouci' ? 'default' : 'outline',
                    size: 'sm',
                  })}
                >
                  <UserCheckIcon aria-hidden="true" className="size-4" />
                  {t('specialist.openVedouci')}
                </Link>
              ) : null}
              {canOpenPrintouts ? (
                <Link
                  to="/platform/tisk"
                  className={buttonVariants({
                    variant: primaryArea === 'printouts' ? 'default' : 'outline',
                    size: 'sm',
                  })}
                >
                  <PrinterIcon aria-hidden="true" className="size-4" />
                  {t('specialist.openPrintouts')}
                </Link>
              ) : null}
            </div>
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
