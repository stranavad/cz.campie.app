import { AlertTriangleIcon, ShieldAlertIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { TurnusHealthRecordItem } from '@repo/schema/health';

import { Badge } from '@/components/ui/badge';
import { statusKeyOf } from '@/features/health/helpers/health-triage.helper';
import { cn } from '@/lib/utils';

interface HealthTriageListProps {
  items: readonly TurnusHealthRecordItem[];
  selectedId: string | null;
  onSelect: (participantId: string) => void;
}

// Clinical triage list of Registered Participants for /platform/zdravotnik. EpiPen danger badge always renders
// when flags.hasEpipen === true, even when flags.hasCave === false.
export function HealthTriageList({ items, selectedId, onSelect }: HealthTriageListProps) {
  const { t } = useTranslation('health');

  return (
    <ul className="flex flex-col gap-2">
      {items.map((item) => {
        const isSelected = item.participantId === selectedId;
        const statusKey = statusKeyOf(item.status, item.source);
        const statusVariant =
          statusKey === 'filled' || statusKey === 'paper'
            ? 'success'
            : statusKey === 'in_progress'
              ? 'warning'
              : 'neutral';

        return (
          <li key={item.participantId} className="content-auto">
            <button
              type="button"
              aria-current={isSelected ? 'true' : undefined}
              onClick={() => onSelect(item.participantId)}
              className={cn(
                'flex min-h-16 w-full cursor-pointer flex-col gap-2 rounded-2xl border p-3.5 text-left transition-colors',
                isSelected ? 'border-brand bg-brand-soft' : 'border-border bg-card hover:bg-muted/70',
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                  <span className="font-bold break-words">
                    {item.lastName} {item.firstName}
                  </span>
                  {item.ageOnStart === null ? null : (
                    <span className="text-xs text-muted-foreground">{t('age', { count: item.ageOnStart })}</span>
                  )}
                  {item.oddil === null ? null : (
                    <span className="text-xs text-muted-foreground">{t('oddilTag', { oddil: item.oddil })}</span>
                  )}
                </div>
                <Badge variant={statusVariant}>{t(`statuses.${statusKey}`)}</Badge>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {item.flags.hasEpipen ? (
                  <Badge variant="danger">
                    <ShieldAlertIcon aria-hidden="true" className="size-3" />
                    {t('badges.epipen')}
                  </Badge>
                ) : null}
                {item.flags.hasCave ? (
                  <Badge variant="danger">
                    <AlertTriangleIcon aria-hidden="true" className="size-3" />
                    {t('badges.cave')}
                  </Badge>
                ) : null}
                {item.flags.hasMedications ? <Badge variant="warning">{t('badges.medications')}</Badge> : null}
                {item.flags.hasAllergies ? <Badge variant="warning">{t('badges.allergies')}</Badge> : null}
                {item.flags.hasDiet ? <Badge variant="warning">{t('badges.diet')}</Badge> : null}
                {item.flags.swimmer === 'no' ? <Badge variant="neutral">{t('badges.nonSwimmer')}</Badge> : null}
                {item.flags.swimmer === 'weak' ? <Badge variant="neutral">{t('badges.weakSwimmer')}</Badge> : null}
                {item.flags.bedwetting === true ? <Badge variant="neutral">{t('badges.bedwetting')}</Badge> : null}
              </div>

              {item.healthDocuments.length === 0 ? null : (
                <div className="flex flex-wrap items-center gap-1.5 border-t border-border-subtle pt-2 text-xs">
                  {item.healthDocuments.map((doc) => {
                    const docStatusKey = doc.onPaper ? 'paper' : doc.status;
                    const docVariant =
                      doc.status === 'approved'
                        ? 'success'
                        : doc.status === 'pending'
                          ? 'warning'
                          : doc.status === 'returned'
                            ? 'danger'
                            : 'neutral';

                    return (
                      <Badge key={doc.documentTypeId} variant={docVariant}>
                        {t('documentChip', { name: doc.name, status: t(`documents.statuses.${docStatusKey}`) })}
                      </Badge>
                    );
                  })}
                </div>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
