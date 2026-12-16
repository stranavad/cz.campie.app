import { ImageIcon, MailIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  CAMP_LETTER_BODY_MAX_CHARS,
  CAMP_LETTER_BODY_MAX_LINE_BREAKS,
  countCampLetterLineBreaks,
} from '@repo/schema/camp-letters';

import { SegmentedControl, SegmentedControlItem } from '@/components/ui/segmented-control';
import { formatCzechWeekdayDate } from '@/features/portal/components/camp-letters/camp-letter.helper';
import { cn } from '@/lib/utils';

interface CampLetterPreviewProps {
  campName: string;
  participantFirstName: string;
  targetDeliveryDate: string;
  recipientTitle: string;
  body: string;
  senderName: string;
  photoPreviewUrl: string | null;
}

type PreviewSide = 'front' | 'back';

// Live mini A5 landscape stationery preview showing how the printed front side and optional back-side photo
// will look on half an A4 sheet, alongside character and line-break meters.
export function CampLetterPreview({
  campName,
  participantFirstName,
  targetDeliveryDate,
  recipientTitle,
  body,
  senderName,
  photoPreviewUrl,
}: CampLetterPreviewProps) {
  const { t } = useTranslation('portal');
  const [side, setSide] = useState<PreviewSide>('front');
  const trimmedBody = body.replaceAll('\r\n', '\n').trim();
  const usedChars = trimmedBody.length;
  const usedLines = countCampLetterLineBreaks(trimmedBody);
  const charsOver = usedChars > CAMP_LETTER_BODY_MAX_CHARS;
  const linesOver = usedLines > CAMP_LETTER_BODY_MAX_LINE_BREAKS;
  const formattedDate = targetDeliveryDate === '' ? '' : formatCzechWeekdayDate(targetDeliveryDate);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold text-foreground">{t('campLetters.preview.title')}</span>
        <SegmentedControl aria-label={t('campLetters.preview.title')}>
          <SegmentedControlItem selected={side === 'front'} onClick={() => setSide('front')}>
            {t('campLetters.preview.frontTab')}
          </SegmentedControlItem>
          <SegmentedControlItem selected={side === 'back'} onClick={() => setSide('back')}>
            {t('campLetters.preview.backTab')}
          </SegmentedControlItem>
        </SegmentedControl>
      </div>

      <div className="relative aspect-[210/148] w-full overflow-hidden rounded-2xl border border-border bg-background p-4 sm:p-5">
        {side === 'front' ? (
          <div className="flex h-full flex-col justify-between gap-2.5 rounded-xl border border-border-subtle bg-card p-3.5 sm:p-4">
            <div className="flex items-start justify-between gap-3 border-b border-border-subtle pb-2">
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="truncate text-[11px] font-semibold tracking-wide text-brand-text uppercase">
                  {campName}
                </span>
                <span className="text-[11px] text-muted-foreground">
                  {formattedDate === ''
                    ? t('campLetters.title')
                    : t('campLetters.preview.postmark', { date: formattedDate })}
                </span>
              </div>
              <div className="flex shrink-0 flex-col items-center justify-center rounded-lg border border-dashed border-brand bg-brand-soft px-2 py-1 text-brand-text">
                <MailIcon aria-hidden="true" className="size-3.5" />
                <span className="text-[9px] font-bold tracking-wider">{t('campLetters.preview.stamp')}</span>
              </div>
            </div>

            <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-hidden">
              <p className="font-display text-sm font-semibold text-foreground sm:text-base">
                {recipientTitle.trim() === '' ? t('campLetters.preview.recipientFallback') : recipientTitle}
              </p>
              <p className="min-h-0 flex-1 overflow-hidden text-xs leading-relaxed wrap-anywhere whitespace-pre-wrap text-foreground/90 sm:text-[13px]">
                {body.trim() === '' ? (
                  <span className="text-muted-foreground">{t('campLetters.preview.bodyFallback')}</span>
                ) : (
                  body
                )}
              </p>
            </div>

            {senderName.trim() === '' ? null : (
              <p className="truncate border-t border-border-subtle pt-1.5 text-right text-xs font-semibold text-foreground">
                {senderName}
              </p>
            )}
          </div>
        ) : (
          <div className="flex h-full flex-col items-center justify-between gap-2 rounded-xl border border-border-subtle bg-card p-3">
            {photoPreviewUrl === null ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center text-muted-foreground">
                <ImageIcon aria-hidden="true" className="size-7 text-subtle-foreground" />
                <p className="max-w-xs text-xs">{t('campLetters.preview.photoEmpty')}</p>
              </div>
            ) : (
              <div className="flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden rounded-lg bg-muted">
                <img
                  src={photoPreviewUrl}
                  alt={t('campLetters.preview.photoCaption', { name: participantFirstName })}
                  className="h-full w-full object-contain"
                />
              </div>
            )}
            <p className="text-[11px] text-subtle-foreground">
              {t('campLetters.preview.photoCaption', { name: participantFirstName })}
            </p>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
        <span className={cn(charsOver ? 'font-semibold text-danger-foreground' : 'text-muted-foreground')}>
          {t('campLetters.composer.charsMeter', { used: usedChars, max: CAMP_LETTER_BODY_MAX_CHARS })}
        </span>
        <span className={cn(linesOver ? 'font-semibold text-danger-foreground' : 'text-muted-foreground')}>
          {t('campLetters.composer.linesMeter', { used: usedLines, max: CAMP_LETTER_BODY_MAX_LINE_BREAKS })}
        </span>
      </div>
    </div>
  );
}
