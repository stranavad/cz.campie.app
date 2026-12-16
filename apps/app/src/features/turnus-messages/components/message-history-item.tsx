import { useTranslation } from 'react-i18next';

import type { TurnusMessage } from '@repo/schema/emails';
import { czechDateTime } from '@repo/schema/shared';

import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';

interface MessageHistoryItemProps {
  message: TurnusMessage;
}

export function MessageHistoryItem({ message }: MessageHistoryItemProps) {
  const { t } = useTranslation('turnusMessages');
  const placeId = message.audienceFilter.boardingPlaceId;
  const placeLabel =
    placeId === undefined
      ? null
      : placeId === 'own'
        ? t('compose.ownTransport')
        : (message.boardingPlaceLabel ?? placeId);
  const oddilLabel =
    message.audienceFilter.oddilId === undefined ? null : (message.oddilName ?? t('history.oddilDeleted'));
  const sender =
    message.sentByAdminName === null
      ? t('history.sentByUnknown')
      : t('history.sentBy', { name: message.sentByAdminName });

  return (
    <Card className="flex flex-col gap-3 p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="text-base font-bold text-foreground">{message.subject}</h3>
          <p className="text-xs text-muted-foreground">
            {t('history.sentMeta', { date: czechDateTime(message.sentAt), sender })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="brand">{t(`compose.statuses.${message.audienceFilter.status}`)}</Badge>
          {placeLabel === null ? null : (
            <Badge variant="outline">{t('history.boardingPlace', { place: placeLabel })}</Badge>
          )}
          {oddilLabel === null ? null : <Badge variant="outline">{t('history.oddil', { name: oddilLabel })}</Badge>}
          <Badge variant="neutral">{t('history.recipients', { count: message.recipientCount })}</Badge>
          {message.skippedUndeliverableCount > 0 ? (
            <Badge variant="warning">{t('history.skipped', { count: message.skippedUndeliverableCount })}</Badge>
          ) : null}
        </div>
      </div>

      <p className="text-sm whitespace-pre-wrap text-foreground">{message.body}</p>
    </Card>
  );
}
