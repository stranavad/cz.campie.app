import { MailIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { TurnusMessage } from '@repo/schema/emails';

import { EmptyState } from '@/components/empty-state';
import { Alert } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import { MessageHistoryItem } from '@/features/turnus-messages/components/message-history-item';

interface MessageHistoryListProps {
  messages: readonly TurnusMessage[] | undefined;
  isPending: boolean;
  isError: boolean;
}

export function MessageHistoryList({ messages, isPending, isError }: MessageHistoryListProps) {
  const { t } = useTranslation('turnusMessages');

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-heading">{t('history.title')}</h2>

      {isPending ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-28 w-full rounded-3xl" />
          <Skeleton className="h-28 w-full rounded-3xl" />
        </div>
      ) : isError ? (
        <Alert variant="danger" role="alert">
          {t('history.error')}
        </Alert>
      ) : messages === undefined || messages.length === 0 ? (
        <EmptyState icon={<MailIcon />} title={t('history.emptyTitle')} description={t('history.emptyDescription')} />
      ) : (
        <div className="flex flex-col gap-3">
          {messages.map((message) => (
            <MessageHistoryItem key={message.id} message={message} />
          ))}
        </div>
      )}
    </section>
  );
}
