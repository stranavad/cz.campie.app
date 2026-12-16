import { DownloadIcon, FileSpreadsheetIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Alert } from '@/components/ui/alert';
import { Button, buttonVariants } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { SegmentedControl, SegmentedControlCount, SegmentedControlItem } from '@/components/ui/segmented-control';
import { useStartVedouciExportMutation, useVedouciExportQuery } from '@/features/vedouci/api/vedouci.queries';

export type VedouciScope = 'selectedTurnus' | 'allCamp';

interface ExportVedouciDialogProps {
  open: boolean;
  organisationId: string;
  campId: string;
  campName: string;
  turnusId: string;
  turnusName: string;
  defaultScope: VedouciScope;
  turnusCount: number;
  campCount: number;
  onClose: () => void;
}

export function ExportVedouciDialog({
  open,
  organisationId,
  campId,
  campName,
  turnusId,
  turnusName,
  defaultScope,
  turnusCount,
  campCount,
  onClose,
}: ExportVedouciDialogProps) {
  const { t } = useTranslation('vedouci');
  const [scope, setScope] = useState<VedouciScope>(defaultScope);
  const [includeBirthNumber, setIncludeBirthNumber] = useState(false);
  const [exportId, setExportId] = useState<string | null>(null);

  const start = useStartVedouciExportMutation(organisationId, campId);
  const current = useVedouciExportQuery(organisationId, exportId);
  const file = current.data?.file ?? null;
  const expired = current.data?.status === 'expired';
  const isWorking =
    start.isPending || (exportId !== null && file === null && !expired && !current.isError && !current.gaveUp);

  const handleScopeChange = (nextScope: VedouciScope) => {
    setScope(nextScope);
    setExportId(null);
    start.reset();
  };

  const handleBirthNumberChange = (checked: boolean) => {
    setIncludeBirthNumber(checked);
    setExportId(null);
    start.reset();
  };

  const handleStart = () => {
    setExportId(null);
    start.mutate(
      {
        turnusId: scope === 'selectedTurnus' ? turnusId : null,
        includeBirthNumber,
      },
      {
        onSuccess: (started) => setExportId(started.id),
      },
    );
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          onClose();
        }
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <div className="flex flex-col gap-1">
          <DialogTitle>{t('export.title')}</DialogTitle>
          <DialogDescription>{t('export.description')}</DialogDescription>
        </div>

        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium text-foreground">{t('export.scopeLabel')}</span>
            <SegmentedControl aria-label={t('export.scopeLabel')} className="w-full">
              <SegmentedControlItem
                selected={scope === 'selectedTurnus'}
                onClick={() => handleScopeChange('selectedTurnus')}
                className="flex-1 justify-center"
              >
                {t('export.scopeTurnus')}
                <SegmentedControlCount>{turnusCount}</SegmentedControlCount>
              </SegmentedControlItem>
              <SegmentedControlItem
                selected={scope === 'allCamp'}
                onClick={() => handleScopeChange('allCamp')}
                className="flex-1 justify-center"
              >
                {t('export.scopeCamp')}
                <SegmentedControlCount>{campCount}</SegmentedControlCount>
              </SegmentedControlItem>
            </SegmentedControl>
            <p className="text-xs text-muted-foreground">
              {scope === 'selectedTurnus'
                ? t('export.scopeTurnusHint', { turnus: turnusName })
                : t('export.scopeCampHint', { camp: campName })}
            </p>
          </div>

          <label
            htmlFor="vedouci-export-birth-number"
            className="flex cursor-pointer items-start gap-3 rounded-2xl border border-border bg-muted/40 p-3.5 transition-colors hover:bg-muted/60"
          >
            <Checkbox
              id="vedouci-export-birth-number"
              checked={includeBirthNumber}
              onCheckedChange={(checked) => handleBirthNumberChange(checked)}
              className="mt-0.5"
            />
            <span className="flex flex-col gap-1">
              <span className="text-sm font-medium text-foreground">{t('export.includeBirthNumber')}</span>
              <span className="text-xs text-muted-foreground">{t('export.includeBirthNumberHint')}</span>
            </span>
          </label>

          {start.isError || current.isError ? (
            <Alert variant="danger" role="alert">
              {t('export.error')}
            </Alert>
          ) : null}

          {current.gaveUp ? <Alert variant="warning">{t('export.slow')}</Alert> : null}

          {expired ? <Alert variant="warning">{t('export.expired')}</Alert> : null}

          {file === null ? null : (
            <div className="flex flex-col gap-3 rounded-2xl border border-border bg-muted/40 p-4">
              <p className="text-sm text-foreground">{t('export.readyHint')}</p>
              <div>
                <a href={file.url} download className={buttonVariants()}>
                  <DownloadIcon aria-hidden="true" className="size-4" />
                  {t('export.download')}
                </a>
              </div>
            </div>
          )}

          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={onClose}>
              {t('export.close')}
            </Button>
            <Button type="button" disabled={isWorking} onClick={handleStart}>
              <FileSpreadsheetIcon aria-hidden="true" className="size-4" />
              {isWorking ? t('export.working') : t('export.start')}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
