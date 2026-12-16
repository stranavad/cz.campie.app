import { ExternalLinkIcon, ImageIcon, LayersIcon, LoaderCircleIcon, PrinterIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import {
  CAMP_LETTER_MAX_PRINT_BATCH_SIZE,
  matchesCampLetterPrintMode,
  summarizeCampLetterPrintBatch,
  type AdminCampLetter,
  type CampLetterPrintMode,
  type CampLetterQueueCounts,
} from '@repo/schema/camp-letters';
import type { FileLink } from '@repo/schema/files';

import { Alert } from '@/components/ui/alert';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { PrintBatchInput } from '@/features/camp-letters/components/use-camp-letters-admin-page.hook';

export interface ActivePrintState {
  readonly hasActive: boolean;
  readonly file: FileLink | null;
  readonly isWorking: boolean;
  readonly isFailed: boolean;
  readonly isExpired: boolean;
  readonly gaveUp: boolean;
}

export function CampLetterActivePrintBanner({ activePrint }: { readonly activePrint: ActivePrintState }) {
  const { t } = useTranslation('campLetters');

  if (!activePrint.hasActive) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-muted/50 px-4 py-3">
      {activePrint.file !== null ? (
        <>
          <span className="text-sm font-semibold text-foreground">{t('print.batchReadyTitle')}</span>
          <a
            href={activePrint.file.url}
            target="_blank"
            rel="noreferrer"
            className={buttonVariants({ variant: 'default', size: 'sm', className: 'min-h-11' })}
          >
            <ExternalLinkIcon aria-hidden="true" className="size-4" />
            {t('print.batchOpen')}
          </a>
        </>
      ) : activePrint.isWorking ? (
        <span className="inline-flex items-center gap-2 text-sm text-muted-foreground">
          <LoaderCircleIcon aria-hidden="true" className="size-4 animate-spin" />
          {t('print.batchGenerating')}
        </span>
      ) : activePrint.isFailed ? (
        <Alert variant="danger" role="alert" className="w-full">
          {t('print.batchFailed')}
        </Alert>
      ) : activePrint.isExpired ? (
        <span className="text-sm text-muted-foreground">{t('print.batchExpired')}</span>
      ) : activePrint.gaveUp ? (
        <span className="text-sm text-muted-foreground">{t('print.batchSlow')}</span>
      ) : null}
    </div>
  );
}

interface CampLetterPrintBarProps {
  readonly counts: CampLetterQueueCounts;
  readonly letters: readonly AdminCampLetter[];
  readonly activePrint: ActivePrintState;
  readonly onPrint: (input: PrintBatchInput) => void;
}

export function CampLetterPrintBar({ counts, letters, activePrint, onPrint }: CampLetterPrintBarProps) {
  const { t } = useTranslation('campLetters');
  const summary = summarizeCampLetterPrintBatch(letters);
  const idsForMode = (mode: CampLetterPrintMode) =>
    letters
      .filter((letter) => matchesCampLetterPrintMode(letter.hasPhoto, mode))
      .slice(0, CAMP_LETTER_MAX_PRINT_BATCH_SIZE)
      .map(({ id }) => id);
  const triggerForMode = (mode: CampLetterPrintMode) => {
    const letterIds = idsForMode(mode);

    if (letterIds.length === 0) {
      return;
    }

    onPrint({ mode, letterIds, markPrinted: true });
  };

  return (
    <Card className="gap-4 p-4 sm:p-5">
      <div className="flex flex-col gap-1.5 sm:flex-row sm:items-baseline sm:justify-between">
        <div className="flex flex-col gap-1">
          <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            {t('summary.heading')}
          </span>
          <p className="font-display text-lg font-bold text-foreground tabular-nums">
            {t('summary.counts', {
              letters: t('summary.letters', { count: summary.letterCount }),
              withPhoto: summary.withPhotoCount,
              sheets: t('summary.sheets', { count: summary.a4Sheets }),
            })}
          </p>
          {counts.dueTodayLate > 0 ? (
            <p className="text-xs text-warning-foreground">{t('summary.lateNotice', { count: counts.dueTodayLate })}</p>
          ) : null}
          {summary.letterCount > CAMP_LETTER_MAX_PRINT_BATCH_SIZE ? (
            <p className="text-xs text-muted-foreground">
              {t('summary.batchCapNotice', { max: CAMP_LETTER_MAX_PRINT_BATCH_SIZE })}
            </p>
          ) : null}
        </div>

        <span className="inline-flex max-w-full items-center gap-1.5 self-start rounded-full bg-muted px-3 py-1.5 text-xs font-medium text-muted-foreground">
          <PrinterIcon aria-hidden="true" className="size-3.5 shrink-0" />
          <span>{t('summary.printerHint')}</span>
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          disabled={summary.withPhotoCount === 0 || activePrint.isWorking}
          onClick={() => triggerForMode('duplex_photos_only')}
          className="h-auto min-h-11 max-w-full py-2 text-left whitespace-normal sm:whitespace-nowrap"
        >
          <ImageIcon aria-hidden="true" className="size-4" />
          {t('print.duplexPhotosOnly')}
          {summary.withPhotoCount > 0
            ? ` (${summary.withPhotoCount} · ${t('summary.sheets', { count: summary.withPhotoA4Sheets })})`
            : ''}
        </Button>

        <Button
          type="button"
          variant="secondary"
          disabled={summary.withoutPhotoCount === 0 || activePrint.isWorking}
          onClick={() => triggerForMode('single_no_photos')}
          className="h-auto min-h-11 max-w-full py-2 text-left whitespace-normal sm:whitespace-nowrap"
        >
          <PrinterIcon aria-hidden="true" className="size-4" />
          {t('print.singleNoPhotos')}
          {summary.withoutPhotoCount > 0
            ? ` (${summary.withoutPhotoCount} · ${t('summary.sheets', { count: summary.withoutPhotoA4Sheets })})`
            : ''}
        </Button>

        <Button
          type="button"
          variant="outline"
          disabled={summary.letterCount === 0 || activePrint.isWorking}
          onClick={() => triggerForMode('duplex_all')}
          className="h-auto min-h-11 max-w-full py-2 text-left whitespace-normal sm:whitespace-nowrap"
        >
          <LayersIcon aria-hidden="true" className="size-4" />
          {t('print.duplexAll')}
        </Button>

        <Button
          type="button"
          variant="outline"
          disabled={summary.letterCount === 0 || activePrint.isWorking}
          onClick={() => triggerForMode('front_only')}
          className="h-auto min-h-11 max-w-full py-2 text-left whitespace-normal sm:whitespace-nowrap"
        >
          {t('print.frontOnly')}
        </Button>
      </div>

      <CampLetterActivePrintBanner activePrint={activePrint} />
    </Card>
  );
}
