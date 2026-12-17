import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { czechDate } from '@repo/schema/shared';
import type { VedouciDetail } from '@repo/schema/vedouci';

import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card, CardDescription, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { useSetVedouciTurnusyMutation } from '@/features/vedouci/api/vedouci.queries';
import { readVedouciErrorCode } from '@/features/vedouci/helpers/vedouci.helper';
import { toast } from '@/lib/toast';

interface VedouciTurnusyCardProps {
  organisationId: string;
  vedouci: VedouciDetail;
  canWrite: boolean;
}

// Turnus assignments auto-save on every checkbox toggle with toast confirmation.
export function VedouciTurnusyCard({ organisationId, vedouci, canWrite }: VedouciTurnusyCardProps) {
  const { t } = useTranslation('vedouci');
  const setTurnusyMutation = useSetVedouciTurnusyMutation(organisationId, vedouci.id);
  const assignedByTurnusId = new Map(vedouci.turnusAssignments.map((item) => [item.turnusId, item]));
  const [selectedIds, setSelectedIds] = useState<string[]>(vedouci.turnusAssignments.map(({ turnusId }) => turnusId));
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const toggle = (turnusId: string, checked: boolean) => {
    const previous = selectedIds;
    const next = checked ? [...new Set([...previous, turnusId])] : previous.filter((id) => id !== turnusId);

    setErrorMessage(null);
    setSelectedIds(next);

    setTurnusyMutation.mutate(
      { turnusIds: next },
      {
        onSuccess: () => {
          toast.success(t('turnusy.saved'), { id: `vedouci-turnusy-${vedouci.id}` });
        },
        onError: (error) => {
          setSelectedIds(previous);
          const code = readVedouciErrorCode(error);
          setErrorMessage(code === null ? t('errors.unexpected') : t(`errors.${code}`));
        },
      },
    );
  };

  return (
    <Card className="gap-4">
      <div>
        <CardTitle>{t('turnusy.title')}</CardTitle>
        <CardDescription>{t('turnusy.description')}</CardDescription>
      </div>

      {errorMessage === null ? null : (
        <Alert variant="danger" role="alert">
          {errorMessage}
        </Alert>
      )}

      {vedouci.campTurnusy.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('turnusy.empty')}</p>
      ) : (
        <div className="flex flex-col divide-y divide-border-subtle rounded-2xl border border-border-subtle">
          {vedouci.campTurnusy.map((turnus) => {
            const checked = selectedIds.includes(turnus.id);
            const existing = assignedByTurnusId.get(turnus.id);

            return (
              <label
                key={turnus.id}
                className="flex min-h-12 cursor-pointer flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-sm"
              >
                <span className="flex items-center gap-3">
                  <Checkbox
                    checked={checked}
                    disabled={!canWrite || setTurnusyMutation.isPending}
                    onCheckedChange={(next) => toggle(turnus.id, next)}
                  />
                  <span className="flex flex-col">
                    <span className="font-medium text-foreground">{turnus.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {t('turnusy.dates', {
                        start: czechDate(turnus.startDate),
                        end: czechDate(turnus.endDate),
                      })}
                    </span>
                  </span>
                </span>
                {existing?.oddil !== null && existing?.oddil !== undefined ? (
                  <Badge variant="brand">{t('turnusy.oddil', { name: existing.oddil.name })}</Badge>
                ) : null}
              </label>
            );
          })}
        </div>
      )}
    </Card>
  );
}
