import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { CAMP_LETTER_DECLINE_REASON_MAX, type AdminCampLetter } from '@repo/schema/camp-letters';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldLabel } from '@/components/ui/field';
import { Textarea } from '@/components/ui/textarea';

interface CampLetterDeclineDialogProps {
  readonly letter: AdminCampLetter | null;
  readonly isPending: boolean;
  readonly onClose: () => void;
  readonly onConfirm: (reason: string | null) => Promise<void>;
}

export function CampLetterDeclineDialog({ letter, isPending, onClose, onConfirm }: CampLetterDeclineDialogProps) {
  const { t } = useTranslation('campLetters');
  const [reason, setReason] = useState('');
  const [syncedLetterId, setSyncedLetterId] = useState<string | null>(letter?.id ?? null);

  if ((letter?.id ?? null) !== syncedLetterId) {
    setSyncedLetterId(letter?.id ?? null);
    setReason('');
  }

  const participantName = letter === null ? '' : `${letter.participantFirstName} ${letter.participantLastName}`.trim();

  return (
    <Dialog open={letter !== null} onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent>
        <DialogTitle>{t('declineDialog.title')}</DialogTitle>
        <DialogDescription>{t('declineDialog.description', { participant: participantName })}</DialogDescription>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            const trimmed = reason.trim();

            void onConfirm(trimmed === '' ? null : trimmed);
          }}
          className="flex flex-col gap-4"
        >
          <Field>
            <FieldLabel htmlFor="camp-letter-decline-reason">{t('declineDialog.reasonLabel')}</FieldLabel>
            <Textarea
              id="camp-letter-decline-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder={t('declineDialog.reasonPlaceholder')}
              maxLength={CAMP_LETTER_DECLINE_REASON_MAX}
              rows={3}
            />
          </Field>

          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={isPending} className="min-h-11">
              {t('declineDialog.cancel')}
            </Button>
            <Button type="submit" variant="destructive" disabled={isPending} className="min-h-11">
              {t('declineDialog.confirm')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
