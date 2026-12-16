import { useTranslation } from 'react-i18next';

import type { OrganisationUsage } from '@repo/schema/console';
import { czechDate, czechDateTime, czechStorageSize } from '@repo/schema/shared';

import { StatTile } from '@/components/stat-tile';
import { Badge } from '@/components/ui/badge';

interface OrganisationUsageDetailsProps {
  usage: OrganisationUsage;
}

// Per-Organisation usage breakdown from platform summary tables: total Participants, active modules,
// stored file size and per-Turnus counts.
export function OrganisationUsageDetails({ usage }: OrganisationUsageDetailsProps) {
  const { t } = useTranslation(['console', 'camps']);

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-border-subtle bg-muted p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-foreground">{t('usage.title')}</h3>
        <span className="text-xs text-muted-foreground">
          {usage.updatedAt === null
            ? t('usage.notUpdatedYet')
            : t('usage.updatedAt', { at: czechDateTime(usage.updatedAt) })}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <StatTile
          label={t('usage.registered')}
          value={t('usage.count', { value: usage.registeredParticipants })}
          className="bg-card"
        />
        <StatTile
          label={t('usage.cancelled')}
          value={t('usage.count', { value: usage.cancelledParticipants })}
          className="bg-card"
        />
        <StatTile label={t('usage.storage')} value={czechStorageSize(usage.storedFileBytes)} className="bg-card" />
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-semibold text-muted-foreground">{t('usage.activeModules')}</span>
        {usage.activeModules.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('usage.noModules')}</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {usage.activeModules.map((module) => (
              <Badge key={module} variant="outline" className="bg-card">
                {t(`modules.${module}`, { ns: 'camps' })}
              </Badge>
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-xs font-semibold text-muted-foreground">{t('usage.turnusyTitle')}</span>
        {usage.turnusy.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('usage.noTurnusy')}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {usage.turnusy.map((turnus) => (
              <li
                key={turnus.turnusId}
                className="flex flex-col gap-2 rounded-xl border border-border-subtle bg-card p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-semibold break-words text-foreground">{turnus.turnusName}</span>
                  <span className="text-xs text-muted-foreground break-words">
                    {t('usage.turnusMeta', {
                      camp: turnus.campName,
                      from: czechDate(turnus.turnusStartDate),
                      to: czechDate(turnus.turnusEndDate),
                    })}
                  </span>
                  {turnus.campModules.length > 0 ? (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {turnus.campModules.map((module) => (
                        <Badge key={module} variant="neutral" className="h-6 px-2 text-xs">
                          {t(`modules.${module}`, { ns: 'camps' })}
                        </Badge>
                      ))}
                    </div>
                  ) : null}
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  <Badge variant="brand">{t('usage.registeredShort', { count: turnus.registeredParticipants })}</Badge>
                  {turnus.cancelledParticipants > 0 ? (
                    <Badge variant="neutral">
                      {t('usage.cancelledShort', { count: turnus.cancelledParticipants })}
                    </Badge>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
