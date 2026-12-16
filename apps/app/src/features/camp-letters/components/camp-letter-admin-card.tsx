import { Link } from '@tanstack/react-router';
import { BanIcon, ExternalLinkIcon, ImageIcon, PrinterIcon, RotateCcwIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { AdminCampLetter } from '@repo/schema/camp-letters';
import { czechDate, czechDateTime } from '@repo/schema/shared';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { PrintBatchInput } from '@/features/camp-letters/components/use-camp-letters-admin-page.hook';

interface CampLetterAdminCardProps {
  readonly letter: AdminCampLetter;
  readonly oddilyEnabled: boolean;
  readonly canWrite: boolean;
  readonly isPrintWorking: boolean;
  readonly isRestoring: boolean;
  readonly onPrint: (input: PrintBatchInput) => void;
  readonly onDecline: (letter: AdminCampLetter) => void;
  readonly onRestore: (id: string) => void;
}

export function CampLetterAdminCard({
  letter,
  oddilyEnabled,
  canWrite,
  isPrintWorking,
  isRestoring,
  onPrint,
  onDecline,
  onRestore,
}: CampLetterAdminCardProps) {
  const { t } = useTranslation('campLetters');
  const participantFullName = `${letter.participantFirstName} ${letter.participantLastName}`.trim();
  const canPrintLetter = letter.participantStatus === 'registered' && letter.status !== 'declined';

  return (
    <Card className="gap-3 p-4 sm:p-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/platform/prihlasky/$registrationId"
              params={{ registrationId: letter.registrationId }}
              className="font-display text-base font-bold text-foreground underline-offset-4 hover:underline"
            >
              {participantFullName}
            </Link>
            {oddilyEnabled ? (
              <Badge variant={letter.oddilName === null ? 'neutral' : 'brand'}>
                {letter.oddilName ?? t('card.noOddil')}
              </Badge>
            ) : null}
            <Badge variant="outline">{t('card.deliveryDate', { date: czechDate(letter.targetDeliveryDate) })}</Badge>
            {letter.hasPhoto ? (
              <Badge variant="neutral">
                <ImageIcon aria-hidden="true" className="size-3.5" />
                {t('card.photoBadge')}
              </Badge>
            ) : null}
            {letter.isLate ? <Badge variant="warning">{t('card.lateBadge')}</Badge> : null}
            {letter.outOfTurnusDates ? <Badge variant="danger">{t('card.outOfDatesBadge')}</Badge> : null}
            {letter.participantStatus === 'cancelled' ? (
              <Badge variant="danger">{t('card.cancelledParticipantBadge')}</Badge>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span>{t(`card.writerKinds.${letter.writerKind}`)}</span>
            <span className="font-medium text-foreground" title={t('card.writerEmailLabel')}>
              {letter.writerEmail}
            </span>
            <span className="text-subtle-foreground">{t('card.writerEmailLabel')}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {letter.status === 'pending' && canPrintLetter ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isPrintWorking}
              onClick={() =>
                onPrint({
                  mode: letter.hasPhoto ? 'duplex_all' : 'front_only',
                  letterIds: [letter.id],
                  markPrinted: true,
                })
              }
              className="min-h-11"
            >
              <PrinterIcon aria-hidden="true" className="size-4" />
              {t('print.printSingle')}
            </Button>
          ) : null}

          {letter.status === 'printed' && canPrintLetter ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isPrintWorking}
              onClick={() =>
                onPrint({
                  mode: letter.hasPhoto ? 'duplex_all' : 'front_only',
                  letterIds: [letter.id],
                  markPrinted: false,
                })
              }
              className="min-h-11"
            >
              <PrinterIcon aria-hidden="true" className="size-4" />
              {t('print.reprintLetter')}
            </Button>
          ) : null}

          {letter.status === 'pending' && canWrite ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onDecline(letter)}
              className="min-h-11 text-danger-foreground"
            >
              <BanIcon aria-hidden="true" className="size-4" />
              {t('card.declineButton')}
            </Button>
          ) : null}

          {letter.status === 'declined' && canWrite ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isRestoring}
              onClick={() => onRestore(letter.id)}
              className="min-h-11"
            >
              <RotateCcwIcon aria-hidden="true" className="size-4" />
              {t('card.restoreButton')}
            </Button>
          ) : null}
        </div>
      </div>

      <div className="flex flex-col gap-2 rounded-2xl border border-border-subtle bg-background p-3.5 sm:p-4">
        <p className="font-display text-sm font-bold text-foreground sm:text-base">{letter.recipientTitle}</p>
        <p className="text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap text-foreground/90">{letter.body}</p>
        {letter.senderName === null ? null : (
          <p className="border-t border-border-subtle pt-2 text-right text-xs font-semibold text-muted-foreground">
            {t('card.senderLine', { name: letter.senderName })}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {letter.photo !== null ? (
            <a
              href={letter.photo.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-foreground underline underline-offset-4"
            >
              <ExternalLinkIcon aria-hidden="true" className="size-3.5" />
              {t('card.photoLink')}
            </a>
          ) : null}

          {letter.printedAt !== null ? (
            <span>{t('card.printedMeta', { at: czechDateTime(new Date(letter.printedAt)) })}</span>
          ) : null}
          {letter.printedByName !== null ? <span>{t('card.printedBy', { name: letter.printedByName })}</span> : null}
          {letter.printBatchId !== null ? (
            <span className="font-mono">{t('card.batchTag', { batch: letter.printBatchId.slice(0, 8) })}</span>
          ) : null}

          {letter.declinedAt !== null ? (
            <span>{t('card.declinedMeta', { at: czechDateTime(new Date(letter.declinedAt)) })}</span>
          ) : null}
          {letter.declinedByName !== null ? <span>{t('card.declinedBy', { name: letter.declinedByName })}</span> : null}
        </div>
      </div>

      {letter.declineReason !== null ? (
        <div className="rounded-xl border border-border bg-muted/60 px-3 py-2 text-xs text-foreground">
          {t('card.declineReasonLine', { reason: letter.declineReason })}
        </div>
      ) : null}
    </Card>
  );
}
