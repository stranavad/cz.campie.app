import { AlertTriangleIcon, CheckCircle2Icon, MailIcon, PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { AttendanceConfirmation } from '@repo/schema/documents';
import type { InvoiceRequest } from '@repo/schema/registrations';
import { czechDate, czk } from '@repo/schema/shared';

import { DatePicker } from '@/components/date-picker/date-picker';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { AdminConfirmationPdfButton } from '@/core/pdf-jobs';
import {
  useDeleteAttendanceConfirmationMutation,
  useEmailAttendanceConfirmationMutation,
  useUpsertAttendanceConfirmationMutation,
} from '@/features/participants/api/participants.queries';
import { HttpError } from '@/lib/api';

interface AttendanceConfirmationSectionProps {
  organisationId: string;
  participantId: string;
  participantName: string;
  turnusStartDate: string;
  turnusEndDate: string;
  calculatedGuardianShareCzk: number;
  guardianSharePaid: boolean;
  invoiceRequest: InvoiceRequest | null;
  confirmation: AttendanceConfirmation | null;
  canWrite: boolean;
}

// Per-Participant confirmations strip in the admin Registration detail:
// - Download Potvrzení o přihlášení (PDF) when the guardian's share is positive and paid in full
// - Issue / edit / download / email / revoke admin Potvrzení o účasti with freely editable overrides
export function AttendanceConfirmationSection({
  organisationId,
  participantId,
  participantName,
  turnusStartDate,
  turnusEndDate,
  calculatedGuardianShareCzk,
  guardianSharePaid,
  invoiceRequest,
  confirmation,
  canWrite,
}: AttendanceConfirmationSectionProps) {
  const { t } = useTranslation('participants');
  const [isOpen, setOpen] = useState(false);
  const [fromDate, setFromDate] = useState(turnusStartDate);
  const [toDate, setToDate] = useState(turnusEndDate);
  const [omitAmount, setOmitAmount] = useState(false);
  const [amountInput, setAmountInput] = useState(String(calculatedGuardianShareCzk));
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [emailStatus, setEmailStatus] = useState<'sent' | 'disabled' | 'error' | null>(null);

  const fromId = useId();
  const toId = useId();
  const omitId = useId();
  const amountId = useId();
  const noteId = useId();

  const upsert = useUpsertAttendanceConfirmationMutation(organisationId, participantId);
  const remove = useDeleteAttendanceConfirmationMutation(organisationId, participantId);
  const email = useEmailAttendanceConfirmationMutation(organisationId, participantId);

  const canDownloadRegistrationConfirmation = calculatedGuardianShareCzk > 0 && guardianSharePaid;

  const openEditor = () => {
    setFormError(null);
    setEmailStatus(null);

    if (confirmation !== null) {
      setFromDate(confirmation.fromDate);
      setToDate(confirmation.toDate);
      setOmitAmount(confirmation.amountCzk === null);
      setAmountInput(
        confirmation.amountCzk === null ? String(calculatedGuardianShareCzk) : String(confirmation.amountCzk),
      );
      setNote(confirmation.note ?? '');
    } else {
      const fullyInvoiced = calculatedGuardianShareCzk === 0 && invoiceRequest !== null && invoiceRequest.amount > 0;

      setFromDate(turnusStartDate);
      setToDate(turnusEndDate);
      setOmitAmount(fullyInvoiced || !guardianSharePaid);
      setAmountInput(String(calculatedGuardianShareCzk));
      setNote('');
    }

    setOpen(true);
  };

  const handleSubmit = async () => {
    setFormError(null);

    if (fromDate === '' || toDate === '' || fromDate > toDate) {
      setFormError(t('detail.confirmations.dateOrderError'));

      return;
    }

    let amountCzk: number | null = null;

    if (!omitAmount) {
      const trimmed = amountInput.replaceAll(/\s+/g, '');

      if (!/^\d+$/.test(trimmed)) {
        setFormError(t('detail.confirmations.amountError'));

        return;
      }

      amountCzk = Number(trimmed);
    }

    try {
      await upsert.mutateAsync({
        fromDate,
        toDate,
        amountCzk,
        note: note.trim() === '' ? null : note.trim(),
      });
      setOpen(false);
    } catch {
      setFormError(t('detail.confirmations.error'));
    }
  };

  const handleEmail = async () => {
    setEmailStatus(null);

    try {
      await email.mutateAsync();
      setEmailStatus('sent');
    } catch (error) {
      if (error instanceof HttpError && error.code === 'attendance_confirmation_email_disabled') {
        setEmailStatus('disabled');
      } else {
        setEmailStatus('error');
      }
    }
  };

  const handleRevoke = async () => {
    setEmailStatus(null);

    try {
      await remove.mutateAsync();
    } catch {
      setEmailStatus('error');
    }
  };

  if (!canDownloadRegistrationConfirmation && confirmation === null && !canWrite) {
    return null;
  }

  return (
    <div className="flex flex-col gap-2.5 border-t border-border-subtle pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-muted-foreground">{t('detail.confirmations.label')}</span>

        {canDownloadRegistrationConfirmation ? (
          <AdminConfirmationPdfButton
            organisationId={organisationId}
            participantId={participantId}
            kind="registration_confirmation"
          />
        ) : null}

        {confirmation !== null ? (
          <>
            <Badge variant="success">
              {confirmation.amountCzk === null
                ? t('detail.confirmations.issuedWithoutAmount', {
                    from: czechDate(confirmation.fromDate),
                    to: czechDate(confirmation.toDate),
                  })
                : t('detail.confirmations.issuedWithAmount', {
                    from: czechDate(confirmation.fromDate),
                    to: czechDate(confirmation.toDate),
                    amount: czk(confirmation.amountCzk),
                  })}
            </Badge>
            <AdminConfirmationPdfButton
              organisationId={organisationId}
              participantId={participantId}
              kind="attendance_confirmation"
              versionKey={confirmation.updatedAt}
            />
            {canWrite ? (
              <>
                <Button type="button" variant="outline" size="sm" onClick={openEditor} className="min-h-11">
                  <PencilIcon aria-hidden="true" className="size-4" />
                  {t('detail.confirmations.edit')}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={email.isPending}
                  onClick={() => void handleEmail()}
                  className="min-h-11"
                >
                  <MailIcon aria-hidden="true" className="size-4" />
                  {email.isPending ? t('detail.confirmations.emailing') : t('detail.confirmations.email')}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={remove.isPending}
                  onClick={() => void handleRevoke()}
                  className="min-h-11 text-destructive"
                >
                  <Trash2Icon aria-hidden="true" className="size-4" />
                  {remove.isPending ? t('detail.confirmations.revoking') : t('detail.confirmations.revoke')}
                </Button>
              </>
            ) : null}
          </>
        ) : canWrite ? (
          <Button type="button" variant="outline" size="sm" onClick={openEditor} className="min-h-11">
            <PlusIcon aria-hidden="true" className="size-4" />
            {t('detail.confirmations.issue')}
          </Button>
        ) : null}
      </div>

      {emailStatus === 'sent' ? (
        <Alert variant="success">
          <CheckCircle2Icon aria-hidden="true" className="size-4 shrink-0" />
          <span>{t('detail.confirmations.emailed')}</span>
        </Alert>
      ) : null}
      {emailStatus === 'disabled' ? (
        <Alert variant="warning">
          <AlertTriangleIcon aria-hidden="true" className="size-4 shrink-0" />
          <span>{t('detail.confirmations.emailDisabledError')}</span>
        </Alert>
      ) : null}
      {emailStatus === 'error' ? <Alert variant="danger">{t('detail.confirmations.error')}</Alert> : null}

      <Dialog open={isOpen} onOpenChange={setOpen}>
        <DialogContent>
          <DialogTitle>{t('detail.confirmations.dialogTitle', { name: participantName })}</DialogTitle>
          <DialogDescription>{t('detail.confirmations.dialogDescription')}</DialogDescription>

          {!guardianSharePaid && calculatedGuardianShareCzk > 0 ? (
            <div className="flex flex-col gap-1 rounded-2xl border border-warning-foreground/25 bg-warning p-3.5 text-warning-foreground">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <AlertTriangleIcon aria-hidden="true" className="size-4 shrink-0" />
                <span>{t('detail.confirmations.unpaidCalloutTitle')}</span>
              </div>
              <p className="text-xs opacity-90">{t('detail.confirmations.unpaidCalloutBody')}</p>
            </div>
          ) : null}

          {invoiceRequest !== null && invoiceRequest.amount > 0 ? (
            <div className="flex flex-col gap-1 rounded-2xl border border-warning-foreground/25 bg-warning p-3.5 text-warning-foreground">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <AlertTriangleIcon aria-hidden="true" className="size-4 shrink-0" />
                <span>{t('detail.confirmations.invoiceCalloutTitle', { company: invoiceRequest.companyName })}</span>
              </div>
              <p className="text-xs opacity-90">
                {t('detail.confirmations.invoiceCalloutBody', {
                  invoiced: czk(invoiceRequest.amount),
                  share: czk(calculatedGuardianShareCzk),
                })}
              </p>
            </div>
          ) : null}

          <form
            onSubmit={(event) => {
              event.preventDefault();
              void handleSubmit();
            }}
            className="flex flex-col gap-4"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label htmlFor={fromId} className="text-sm font-medium">
                  {t('detail.confirmations.fromDate')}
                </label>
                <DatePicker id={fromId} value={fromDate} onChange={setFromDate} />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor={toId} className="text-sm font-medium">
                  {t('detail.confirmations.toDate')}
                </label>
                <DatePicker id={toId} value={toDate} onChange={setToDate} />
              </div>
            </div>

            <label htmlFor={omitId} className="flex cursor-pointer items-center gap-2.5 text-sm">
              <Checkbox
                id={omitId}
                checked={omitAmount}
                onCheckedChange={(checked) => setOmitAmount(checked === true)}
              />
              <span>{t('detail.confirmations.omitAmount')}</span>
            </label>

            {omitAmount ? null : (
              <div className="flex flex-col gap-1.5">
                <label htmlFor={amountId} className="text-sm font-medium">
                  {t('detail.confirmations.amount')}
                </label>
                <Input
                  id={amountId}
                  type="text"
                  inputMode="numeric"
                  value={amountInput}
                  onChange={(event) => setAmountInput(event.target.value)}
                />
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <label htmlFor={noteId} className="text-sm font-medium">
                {t('detail.confirmations.note')}
              </label>
              <Textarea
                id={noteId}
                rows={3}
                maxLength={500}
                value={note}
                placeholder={t('detail.confirmations.notePlaceholder')}
                onChange={(event) => setNote(event.target.value)}
              />
            </div>

            {formError === null ? null : (
              <Alert variant="danger" role="alert">
                {formError}
              </Alert>
            )}

            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                {t('detail.confirmations.cancel')}
              </Button>
              <Button type="submit" disabled={upsert.isPending}>
                {upsert.isPending ? t('detail.confirmations.saving') : t('detail.confirmations.save')}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
