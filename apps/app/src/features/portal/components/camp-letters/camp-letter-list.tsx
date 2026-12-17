import { AlertCircleIcon, PencilIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { CampLetterStatus, WriterCampLetter } from '@repo/schema/camp-letters';

import { Alert, AlertContent } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle } from '@/components/ui/card';
import {
  campLetterFailureKey,
  formatCzechWeekdayDate,
  type CampLetterFailureKey,
} from '@/features/portal/components/camp-letters/camp-letter.helper';

interface CampLetterListProps {
  letters: readonly WriterCampLetter[];
  canModify: boolean;
  privacyNote: string;
  columns?: 1 | 2;
  onEdit: (letter: WriterCampLetter) => void;
  onDelete: (letterId: string) => Promise<void>;
}

const STATUS_VARIANTS: Record<CampLetterStatus, 'brand' | 'success' | 'neutral'> = {
  pending: 'brand',
  printed: 'success',
  declined: 'neutral',
};

export function CampLetterList({
  letters,
  canModify,
  privacyNote,
  columns = 1,
  onEdit,
  onDelete,
}: CampLetterListProps) {
  const { t } = useTranslation('portal');
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorKey, setErrorKey] = useState<CampLetterFailureKey | null>(null);

  const handleDelete = async (letterId: string) => {
    setErrorKey(null);

    if (confirmingId !== letterId) {
      setConfirmingId(letterId);
      return;
    }

    setDeletingId(letterId);

    try {
      await onDelete(letterId);
      setConfirmingId(null);
    } catch (error) {
      setConfirmingId(null);
      setErrorKey(campLetterFailureKey(error));
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <Card className="gap-4">
      <div className="flex flex-col gap-1">
        <CardTitle>{t('campLetters.list.title')}</CardTitle>
        <CardDescription>{privacyNote}</CardDescription>
      </div>

      {errorKey === null ? null : (
        <Alert variant="danger" role="alert">
          <AlertCircleIcon aria-hidden="true" className="size-4 shrink-0" />
          <AlertContent>{t(`campLetters.failure.${errorKey}`)}</AlertContent>
        </Alert>
      )}

      {letters.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('campLetters.list.empty')}</p>
      ) : (
        <ul className={columns === 2 ? 'grid grid-cols-1 gap-3 md:grid-cols-2' : 'flex flex-col gap-3'}>
          {letters.map((letter) => {
            const editable = canModify && letter.status === 'pending';

            return (
              <li
                key={letter.id}
                className="flex flex-col gap-2.5 rounded-2xl border border-border-subtle bg-muted p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-foreground">
                    {t('campLetters.list.deliveryOn', { date: formatCzechWeekdayDate(letter.targetDeliveryDate) })}
                  </span>
                  <Badge variant={STATUS_VARIANTS[letter.status]}>
                    {t(`campLetters.list.statuses.${letter.status}`)}
                  </Badge>
                </div>

                <p className="text-sm font-semibold text-foreground">{letter.recipientTitle}</p>
                <p className="text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap text-muted-foreground">
                  {letter.body}
                </p>

                {letter.senderName === null ? null : (
                  <p className="text-xs font-medium text-muted-foreground">{letter.senderName}</p>
                )}

                {letter.photo === null ? null : (
                  <div className="max-w-44 overflow-hidden rounded-xl border border-border bg-card">
                    <img src={letter.photo.url} alt={letter.recipientTitle} className="h-28 w-full object-cover" />
                  </div>
                )}

                {editable ? (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button type="button" variant="outline" size="sm" onClick={() => onEdit(letter)}>
                      <PencilIcon aria-hidden="true" />
                      {t('campLetters.list.edit')}
                    </Button>
                    <Button
                      type="button"
                      variant={confirmingId === letter.id ? 'destructive' : 'ghost'}
                      size="sm"
                      disabled={deletingId === letter.id}
                      onClick={() => void handleDelete(letter.id)}
                    >
                      <Trash2Icon aria-hidden="true" />
                      {confirmingId === letter.id ? t('campLetters.list.deleteConfirm') : t('campLetters.list.delete')}
                    </Button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
