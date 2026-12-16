import { MailCheckIcon, SendIcon } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { ConfirmSendDialog } from '@/features/turnus-messages/components/confirm-send-dialog';
import { UndeliverableCallout } from '@/features/turnus-messages/components/undeliverable-callout';
import { useComposeMessage } from '@/features/turnus-messages/components/use-compose-message.hook';
import { cn } from '@/lib/utils';

interface ComposeCardProps {
  organisationId: string;
  turnusId: string;
}

export function ComposeCard({ organisationId, turnusId }: ComposeCardProps) {
  const { t } = useTranslation('turnusMessages');
  const subjectId = useId();
  const bodyId = useId();
  const boardingId = useId();
  const oddilId = useId();
  const state = useComposeMessage(organisationId, turnusId);

  return (
    <Card className="flex flex-col gap-5 p-5 sm:p-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-heading">{t('compose.title')}</h2>
        <p className="text-sm text-muted-foreground">{t('compose.description')}</p>
      </div>

      <fieldset className="flex flex-col gap-2 border-0 p-0">
        <legend className="mb-1 text-sm font-semibold text-foreground">{t('compose.audienceLabel')}</legend>
        <div className="flex flex-wrap gap-2">
          {state.availableStatuses.map((key) => {
            const active = state.status === key;

            return (
              <button
                key={key}
                type="button"
                aria-pressed={active}
                onClick={() => state.handleStatusChange(key)}
                className={cn(
                  'inline-flex min-h-11 cursor-pointer items-center rounded-full border px-3.5 text-sm font-semibold transition-colors',
                  active
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-control bg-card text-foreground hover:bg-muted',
                )}
              >
                {t(`compose.statuses.${key}`)}
              </button>
            );
          })}
        </div>
      </fieldset>

      {state.boardingPlaceOptions.length > 0 || state.oddilOptions.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {state.boardingPlaceOptions.length > 0 ? (
            <Field>
              <FieldLabel htmlFor={boardingId}>{t('compose.boardingPlaceLabel')}</FieldLabel>
              <Select
                id={boardingId}
                value={state.boardingPlaceValue}
                onValueChange={state.handleBoardingPlaceChange}
                options={state.boardingPlaceOptions}
              />
            </Field>
          ) : null}
          {state.oddilOptions.length > 0 ? (
            <Field>
              <FieldLabel htmlFor={oddilId}>{t('compose.oddilLabel')}</FieldLabel>
              <Select
                id={oddilId}
                value={state.oddilValue}
                onValueChange={state.handleOddilChange}
                options={state.oddilOptions}
              />
            </Field>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-col gap-3">
        {state.preview.isPending ? (
          <Skeleton className="h-11 w-full rounded-2xl" />
        ) : state.preview.isError ? (
          <Alert variant="danger" role="alert">
            {t('compose.recipientsError')}
          </Alert>
        ) : state.preview.data !== undefined ? (
          <Alert variant={state.recipientCount === 0 ? 'info' : 'brand'}>
            <span className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
              <span>
                {state.recipientCount === 0
                  ? t('compose.recipientSummaryNone')
                  : t('compose.recipientSummary', { count: state.recipientCount })}
              </span>
              {state.preview.data.skippedUndeliverableCount > 0 ? (
                <span className="text-muted-foreground">
                  {t('compose.skippedSummary', { count: state.preview.data.skippedUndeliverableCount })}
                </span>
              ) : null}
            </span>
          </Alert>
        ) : null}

        {state.preview.data !== undefined ? (
          <UndeliverableCallout participants={state.preview.data.undeliverableParticipants} />
        ) : null}
      </div>

      <div className="flex flex-col gap-4">
        <Field>
          <FieldLabel htmlFor={subjectId}>{t('compose.subjectLabel')}</FieldLabel>
          <Input
            id={subjectId}
            value={state.subject}
            placeholder={t('compose.subjectPlaceholder')}
            aria-invalid={state.subjectError !== null}
            onChange={(event) => state.setSubject(event.target.value)}
          />
          {state.subjectError === null ? null : <FieldError>{state.subjectError}</FieldError>}
        </Field>

        <Field>
          <FieldLabel htmlFor={bodyId}>{t('compose.bodyLabel')}</FieldLabel>
          <Textarea
            id={bodyId}
            rows={7}
            value={state.body}
            placeholder={t('compose.bodyPlaceholder')}
            aria-invalid={state.bodyError !== null}
            onChange={(event) => state.setBody(event.target.value)}
          />
          <FieldDescription>{t('compose.bodyHint')}</FieldDescription>
          {state.bodyError === null ? null : <FieldError>{state.bodyError}</FieldError>}
        </Field>
      </div>

      {state.testSent ? <Alert variant="success">{t('compose.testSent')}</Alert> : null}
      {state.testFailure === null ? null : (
        <Alert variant="danger" role="alert">
          {state.testFailure}
        </Alert>
      )}
      {state.sentCount === null ? null : (
        <Alert variant="success">{t('compose.sentSuccess', { count: state.sentCount })}</Alert>
      )}
      {state.sendFailure === null ? null : (
        <Alert variant="danger" role="alert">
          {state.sendFailure}
        </Alert>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" disabled={!state.canSend} onClick={state.handleOpenConfirm}>
          <SendIcon aria-hidden="true" className="size-4" />
          {state.isSending ? t('compose.sending') : t('compose.sendButton')}
        </Button>
        <Button type="button" variant="outline" disabled={state.isSendingTest} onClick={state.handleTestSend}>
          <MailCheckIcon aria-hidden="true" className="size-4" />
          {state.isSendingTest ? t('compose.testSending') : t('compose.testButton')}
        </Button>
      </div>

      <ConfirmSendDialog
        open={state.confirmOpen}
        onOpenChange={state.setConfirmOpen}
        subject={state.subject.trim()}
        recipientCount={state.recipientCount}
        undeliverableCount={state.preview.data?.undeliverableParticipants.length ?? 0}
        isPending={state.isSending}
        onConfirm={state.handleConfirmSend}
      />
    </Card>
  );
}
