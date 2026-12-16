import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { czechDate } from '@repo/schema/shared';
import type { VedouciDetail } from '@repo/schema/vedouci';

import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { useSetVedouciTurnusyMutation } from '@/features/vedouci/api/vedouci.queries';
import { readVedouciErrorCode } from '@/features/vedouci/helpers/vedouci.helper';

interface VedouciTurnusyCardProps {
  organisationId: string;
  vedouci: VedouciDetail;
  canWrite: boolean;
}

export function VedouciTurnusyCard({ organisationId, vedouci, canWrite }: VedouciTurnusyCardProps) {
  const { t } = useTranslation('vedouci');
  const setTurnusyMutation = useSetVedouciTurnusyMutation(organisationId, vedouci.id);
  const assignedByTurnusId = new Map(vedouci.turnusAssignments.map((item) => [item.turnusId, item]));
  const [selectedIds, setSelectedIds] = useState<string[]>(vedouci.turnusAssignments.map(({ turnusId }) => turnusId));
  const [statusMessage, setStatusMessage] = useState<{ kind: 'success' | 'danger'; text: string } | null>(null);

  const toggle = (turnusId: string, checked: boolean) => {
    setStatusMessage(null);
    setSelectedIds((current) =>
      checked ? [...new Set([...current, turnusId])] : current.filter((id) => id !== turnusId),
    );
  };

  const handleSave = () => {
    setStatusMessage(null);
    setTurnusyMutation.mutate(
      { turnusIds: selectedIds },
      {
        onSuccess: () => {
          setStatusMessage({ kind: 'success', text: t('turnusy.saved') });
        },
        onError: (error) => {
          const code = readVedouciErrorCode(error);
          setStatusMessage({ kind: 'danger', text: code === null ? t('errors.unexpected') : t(`errors.${code}`) });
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

      {statusMessage === null ? null : (
        <Alert variant={statusMessage.kind} role={statusMessage.kind === 'danger' ? 'alert' : 'status'}>
          {statusMessage.text}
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
                    disabled={!canWrite}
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

      {canWrite && vedouci.campTurnusy.length > 0 ? (
        <div className="flex justify-end">
          <Button type="button" onClick={handleSave} disabled={setTurnusyMutation.isPending}>
            {setTurnusyMutation.isPending ? t('turnusy.saving') : t('turnusy.save')}
          </Button>
        </div>
      ) : null}
    </Card>
  );
}
