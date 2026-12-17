import { AlertCircleIcon, CameraIcon, ClockIcon, SendIcon, Trash2Icon } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import {
  CAMP_LETTER_BODY_MAX_CHARS,
  CAMP_LETTER_RECIPIENT_TITLE_MAX,
  CAMP_LETTER_SENDER_NAME_MAX,
  type WriterCampLetter,
} from '@repo/schema/camp-letters';

import { FileButton } from '@/components/file-button';
import { Alert, AlertContent } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { CampLetterPreview } from '@/features/portal/components/camp-letters/camp-letter-preview';
import {
  useCampLetterComposer,
  type CampLetterDraftSubmit,
} from '@/features/portal/components/camp-letters/use-camp-letter-composer.hook';

interface CampLetterComposerProps {
  campName: string;
  participantFirstName: string;
  turnus: { readonly startDate: string; readonly endDate: string };
  takenDates: readonly string[];
  dailyLimit: number;
  now: Date;
  editingLetter: WriterCampLetter | null;
  requireRelativeIdentity: boolean;
  defaultWriterEmail?: string;
  onSubmit: (draft: CampLetterDraftSubmit) => Promise<void>;
  onCancelEdit: () => void;
}

export function CampLetterComposer({
  campName,
  participantFirstName,
  turnus,
  takenDates,
  dailyLimit,
  now,
  editingLetter,
  requireRelativeIdentity,
  defaultWriterEmail,
  onSubmit,
  onCancelEdit,
}: CampLetterComposerProps) {
  const { t } = useTranslation('portal');
  const idPrefix = useId();
  const composer = useCampLetterComposer({
    turnus,
    takenDates,
    now,
    editingLetter,
    requireRelativeIdentity,
    defaultWriterEmail,
    onSubmit,
  });

  return (
    <Card className="gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle>
          {editingLetter === null
            ? t('campLetters.composer.newTitle', { name: participantFirstName })
            : t('campLetters.composer.editTitle')}
        </CardTitle>
        {editingLetter === null ? null : (
          <Button type="button" variant="ghost" size="sm" onClick={onCancelEdit}>
            {t('campLetters.composer.cancelEdit')}
          </Button>
        )}
      </div>

      <p className="text-sm text-muted-foreground">{t('campLetters.quotaHint', { count: dailyLimit })}</p>

      {composer.noAvailableDates ? (
        <Alert variant="info">
          <AlertCircleIcon aria-hidden="true" className="size-4 shrink-0" />
          <AlertContent>{t('campLetters.composer.noAvailableDates')}</AlertContent>
        </Alert>
      ) : null}

      {composer.errorKey === null ? null : (
        <Alert variant="danger" role="alert">
          <AlertCircleIcon aria-hidden="true" className="size-4 shrink-0" />
          <AlertContent>{t(`campLetters.failure.${composer.errorKey}`)}</AlertContent>
        </Alert>
      )}

      {composer.successMessage === null ? null : (
        <Alert variant="success">
          <AlertContent>{composer.successMessage}</AlertContent>
        </Alert>
      )}

      <form
        className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(21rem,26rem)] lg:gap-6"
        onSubmit={(event) => {
          event.preventDefault();
          void composer.submit();
        }}
      >
        <div className="flex min-w-0 flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor={`${idPrefix}-date`}>{t('campLetters.composer.targetDate')}</FieldLabel>
              <Select
                id={`${idPrefix}-date`}
                value={composer.targetDeliveryDate === '' ? null : composer.targetDeliveryDate}
                onValueChange={composer.setTargetDeliveryDate}
                options={composer.dateOptions}
                placeholder={t('campLetters.composer.targetDatePlaceholder')}
                disabled={composer.noAvailableDates || composer.isSubmitting}
              />
            </Field>

            <Field>
              <FieldLabel htmlFor={`${idPrefix}-recipient`}>{t('campLetters.composer.recipientTitle')}</FieldLabel>
              <Input
                id={`${idPrefix}-recipient`}
                value={composer.recipientTitle}
                maxLength={CAMP_LETTER_RECIPIENT_TITLE_MAX}
                placeholder={t('campLetters.composer.recipientTitlePlaceholder')}
                disabled={composer.noAvailableDates || composer.isSubmitting}
                onChange={(event) => composer.setRecipientTitle(event.target.value)}
                required
              />
            </Field>
          </div>

          {composer.showSameDayHint ? (
            <Alert variant="warning">
              <ClockIcon aria-hidden="true" className="size-4 shrink-0" />
              <AlertContent>{t('campLetters.composer.sameDayCutoffHint')}</AlertContent>
            </Alert>
          ) : null}

          <Field>
            <FieldLabel htmlFor={`${idPrefix}-body`}>{t('campLetters.composer.body')}</FieldLabel>
            <Textarea
              id={`${idPrefix}-body`}
              rows={6}
              value={composer.body}
              maxLength={CAMP_LETTER_BODY_MAX_CHARS}
              placeholder={t('campLetters.composer.bodyPlaceholder')}
              disabled={composer.noAvailableDates || composer.isSubmitting}
              onChange={(event) => composer.setBody(event.target.value)}
              required
            />
          </Field>

          <div className={requireRelativeIdentity ? 'grid grid-cols-1 gap-4 sm:grid-cols-2' : 'flex flex-col gap-4'}>
            <Field>
              <FieldLabel htmlFor={`${idPrefix}-sender`}>
                {requireRelativeIdentity
                  ? t('campLetters.composer.senderName')
                  : t('campLetters.composer.senderNameOptional')}
              </FieldLabel>
              <Input
                id={`${idPrefix}-sender`}
                value={composer.senderName}
                maxLength={CAMP_LETTER_SENDER_NAME_MAX}
                placeholder={t('campLetters.composer.senderNamePlaceholder')}
                disabled={composer.noAvailableDates || composer.isSubmitting}
                onChange={(event) => composer.setSenderName(event.target.value)}
                required={requireRelativeIdentity}
              />
            </Field>

            {requireRelativeIdentity ? (
              <Field>
                <FieldLabel htmlFor={`${idPrefix}-email`}>
                  {composer.writerEmailRequired
                    ? t('campLetters.composer.writerEmail')
                    : t('campLetters.composer.writerEmailOptional')}
                </FieldLabel>
                <Input
                  id={`${idPrefix}-email`}
                  type="email"
                  value={composer.writerEmail}
                  placeholder={t('campLetters.composer.writerEmailPlaceholder')}
                  disabled={composer.noAvailableDates || composer.isSubmitting}
                  onChange={(event) => composer.setWriterEmail(event.target.value)}
                  required={composer.writerEmailRequired}
                />
                <FieldDescription>
                  {composer.writerEmailRequired
                    ? t('campLetters.composer.writerEmailHint')
                    : t('campLetters.composer.writerEmailEditHint')}
                </FieldDescription>
              </Field>
            ) : null}
          </div>

          <Field>
            <FieldLabel>{t('campLetters.composer.photoLabel')}</FieldLabel>
            <div className="flex flex-wrap items-center gap-2">
              <FileButton
                label={
                  composer.isCompressingPhoto
                    ? t('campLetters.composer.compressingPhoto')
                    : composer.hasPhoto
                      ? t('campLetters.composer.replacePhoto')
                      : t('campLetters.composer.choosePhoto')
                }
                accept="image/jpeg,image/png,image/webp"
                icon={<CameraIcon aria-hidden="true" />}
                disabled={composer.noAvailableDates || composer.isSubmitting || composer.isCompressingPhoto}
                onFile={(file) => void composer.pickPhoto(file)}
              />
              {composer.hasPhoto ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={composer.isSubmitting}
                  onClick={composer.clearPhoto}
                >
                  <Trash2Icon aria-hidden="true" />
                  {t('campLetters.composer.removePhoto')}
                </Button>
              ) : null}
            </div>
            <FieldDescription>{t('campLetters.composer.photoHint')}</FieldDescription>
          </Field>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button
              type="submit"
              variant="brand"
              size="lg"
              className="w-full sm:w-auto"
              disabled={composer.noAvailableDates || composer.isSubmitting || composer.isCompressingPhoto}
            >
              <SendIcon aria-hidden="true" />
              {composer.isSubmitting
                ? t('campLetters.composer.submitting')
                : editingLetter === null
                  ? t('campLetters.composer.submitNew')
                  : t('campLetters.composer.submitEdit')}
            </Button>
          </div>
        </div>

        <div className="min-w-0 lg:sticky lg:top-6">
          <CampLetterPreview
            campName={campName}
            participantFirstName={participantFirstName}
            targetDeliveryDate={composer.targetDeliveryDate}
            recipientTitle={composer.recipientTitle}
            body={composer.body}
            senderName={composer.senderName}
            photoPreviewUrl={composer.photoPreviewUrl}
          />
        </div>
      </form>
    </Card>
  );
}
