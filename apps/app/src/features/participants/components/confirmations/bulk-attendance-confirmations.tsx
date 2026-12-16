import { CheckCircle2Icon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { czechDate, czk } from '@repo/schema/shared';

import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  useBulkIssueAttendanceConfirmationsMutation,
  useTurnusAttendanceConfirmationsQuery,
} from '@/features/participants/api/participants.queries';

interface BulkAttendanceConfirmationsProps {
  organisationId: string;
  turnusId: string;
}

// Turnus-wide bulk issuance of Potvrzení o účasti: pre-selects active Registered Participants with full Turnus
// dates and calculated Guardian shares; admin can uncheck exceptions (e.g. kids who left early) and issue the rest.
export function BulkAttendanceConfirmations({ organisationId, turnusId }: BulkAttendanceConfirmationsProps) {
  const { t } = useTranslation('participants');
  const query = useTurnusAttendanceConfirmationsQuery(organisationId, turnusId, true);
  const bulk = useBulkIssueAttendanceConfirmationsMutation(organisationId, turnusId);
  // Tracks explicit checkbox overrides; defaults to pre-selecting every active Registered Participant.
  const [overrides, setOverrides] = useState<Readonly<Record<string, boolean>>>({});
  const [issuedCount, setIssuedCount] = useState<number | null>(null);

  if (query.isPending) {
    return <p className="text-sm text-muted-foreground">{t('loading')}</p>;
  }

  if (query.isError || query.data === undefined) {
    return <Alert variant="danger">{t('detail.confirmations.bulk.error')}</Alert>;
  }

  const { turnus, participants } = query.data;

  if (participants.length === 0) {
    return <p className="text-sm text-muted-foreground">{t('detail.confirmations.bulk.empty')}</p>;
  }

  const isSelected = (item: (typeof participants)[number]) =>
    item.confirmation === null && (overrides[item.participantId] ?? item.guardianPaidInFull);
  const selectedIds = participants.filter((item) => isSelected(item)).map(({ participantId }) => participantId);

  const toggle = (participantId: string, checked: boolean) => {
    setIssuedCount(null);
    setOverrides((current) => ({ ...current, [participantId]: checked }));
  };

  const selectUnissued = () => {
    setIssuedCount(null);
    setOverrides(
      Object.fromEntries(participants.map(({ participantId, confirmation }) => [participantId, confirmation === null])),
    );
  };

  const selectPaidUnissued = () => {
    setIssuedCount(null);
    setOverrides(
      Object.fromEntries(
        participants.map(({ participantId, confirmation, guardianPaidInFull }) => [
          participantId,
          confirmation === null && guardianPaidInFull,
        ]),
      ),
    );
  };

  const clearSelection = () => {
    setIssuedCount(null);
    setOverrides(Object.fromEntries(participants.map(({ participantId }) => [participantId, false])));
  };

  const handleIssue = async () => {
    if (selectedIds.length === 0) {
      return;
    }

    setIssuedCount(null);

    try {
      const result = await bulk.mutateAsync(selectedIds);

      setIssuedCount(result.issued);
    } catch {
      // Failure state is surfaced by `bulk.isError` below.
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        {t('detail.confirmations.bulk.intro', {
          turnus: turnus.name,
          from: czechDate(turnus.startDate),
          to: czechDate(turnus.endDate),
        })}
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={selectPaidUnissued}>
          {t('detail.confirmations.bulk.selectPaidUnissued')}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={selectUnissued}>
          {t('detail.confirmations.bulk.selectUnissued')}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={clearSelection}>
          {t('detail.confirmations.bulk.clear')}
        </Button>
      </div>

      <div className="flex max-h-80 flex-col gap-2 overflow-y-auto rounded-2xl border border-border-subtle p-2">
        {participants.map((item) => {
          const alreadyIssued = item.confirmation !== null;
          const checked = isSelected(item);
          const fullyInvoiced =
            item.calculatedGuardianShareCzk === 0 && item.invoicedAmountCzk !== null && item.invoicedAmountCzk > 0;
          const shareLabel = !item.guardianPaidInFull
            ? t('detail.confirmations.bulk.shareUnpaid')
            : fullyInvoiced
              ? t('detail.confirmations.bulk.shareWithoutAmount')
              : czk(item.calculatedGuardianShareCzk);

          return (
            <label
              key={item.participantId}
              className={
                alreadyIssued
                  ? 'flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm opacity-70'
                  : 'flex cursor-pointer flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm transition-colors hover:bg-muted/50'
              }
            >
              <div className="flex min-w-0 items-center gap-3">
                <Checkbox
                  checked={checked}
                  disabled={alreadyIssued}
                  onCheckedChange={(value) => toggle(item.participantId, value === true)}
                />
                <div className="flex min-w-0 flex-col">
                  <span className="font-medium">{t('name', { first: item.firstName, last: item.lastName })}</span>
                  <span className="text-xs text-muted-foreground">
                    {t('detail.confirmations.bulk.rowSubtitle', {
                      symbol: item.variableSymbol,
                      share: shareLabel,
                    })}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {!item.guardianPaidInFull ? (
                  <Badge variant="warning">{t('detail.confirmations.bulk.unpaidTag')}</Badge>
                ) : null}
                {item.invoicedAmountCzk !== null && item.invoicedAmountCzk > 0 ? (
                  <Badge variant="warning">
                    {t('detail.confirmations.bulk.invoicedTag', { amount: czk(item.invoicedAmountCzk) })}
                  </Badge>
                ) : null}
                <Badge variant={alreadyIssued ? 'success' : 'neutral'}>
                  {t(alreadyIssued ? 'detail.confirmations.bulk.alreadyIssued' : 'detail.confirmations.bulk.notIssued')}
                </Badge>
              </div>
            </label>
          );
        })}
      </div>

      {issuedCount === null ? null : (
        <Alert variant="success">
          <CheckCircle2Icon aria-hidden="true" className="size-4 shrink-0" />
          <span>{t('detail.confirmations.bulk.done', { count: issuedCount })}</span>
        </Alert>
      )}

      {bulk.isError ? (
        <Alert variant="danger" role="alert">
          {t('detail.confirmations.bulk.error')}
        </Alert>
      ) : null}

      <div className="flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          disabled={selectedIds.length === 0 || bulk.isPending}
          onClick={() => void handleIssue()}
          className="min-h-11"
        >
          {bulk.isPending
            ? t('detail.confirmations.bulk.issuing')
            : t('detail.confirmations.bulk.issueSelected', { count: selectedIds.length })}
        </Button>
      </div>
    </div>
  );
}
