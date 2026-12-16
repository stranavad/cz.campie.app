import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { czechDate } from '@repo/schema/shared';
import { createVedouciBodySchema, type CreateVedouciBody, type VedouciCampTurnus } from '@repo/schema/vedouci';

import { DatePicker } from '@/components/date-picker/date-picker';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';

interface CreateVedouciDialogProps {
  open: boolean;
  campTurnusy: readonly VedouciCampTurnus[];
  defaultTurnusId: string | null;
  isPending: boolean;
  errorMessage: string | null;
  onClose: () => void;
  onSubmit: (body: CreateVedouciBody) => void;
}

export function CreateVedouciDialog({
  open,
  campTurnusy,
  defaultTurnusId,
  isPending,
  errorMessage,
  onClose,
  onSubmit,
}: CreateVedouciDialogProps) {
  const { t } = useTranslation('vedouci');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [role, setRole] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [birthNumber, setBirthNumber] = useState('');
  const [address, setAddress] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [bankAccount, setBankAccount] = useState('');
  const [selectedTurnusIds, setSelectedTurnusIds] = useState<string[]>(
    defaultTurnusId !== null && campTurnusy.some(({ id }) => id === defaultTurnusId) ? [defaultTurnusId] : [],
  );
  const [validationError, setValidationError] = useState<string | null>(null);

  const toggleTurnus = (turnusId: string, checked: boolean) => {
    setSelectedTurnusIds((current) =>
      checked ? [...new Set([...current, turnusId])] : current.filter((id) => id !== turnusId),
    );
  };

  const handleSubmit = () => {
    setValidationError(null);

    const parsed = createVedouciBodySchema.safeParse({
      firstName,
      lastName,
      role: role.trim() === '' ? null : role,
      birthDate: birthDate === '' ? null : birthDate,
      birthNumber: birthNumber.trim() === '' ? null : birthNumber,
      address: address.trim() === '' ? null : address,
      email: email.trim() === '' ? null : email,
      phone: phone.trim() === '' ? null : phone,
      bankAccount: bankAccount.trim() === '' ? null : bankAccount,
      turnusIds: selectedTurnusIds,
    });

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      const field = firstIssue?.path[0];

      if (field === 'firstName' || field === 'lastName') {
        setValidationError(t('personal.nameRequired'));
      } else if (field === 'birthDate') {
        setValidationError(t('personal.invalidBirthDate'));
      } else if (field === 'email') {
        setValidationError(t('personal.invalidEmail'));
      } else {
        setValidationError(t('errors.unexpected'));
      }

      return;
    }

    onSubmit(parsed.data);
  };

  const shownError = validationError ?? errorMessage;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          onClose();
        }
      }}
    >
      <DialogContent className="sm:max-w-xl">
        <div className="flex flex-col gap-1">
          <DialogTitle>{t('createDialog.title')}</DialogTitle>
          <DialogDescription>{t('createDialog.description')}</DialogDescription>
        </div>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            handleSubmit();
          }}
          className="flex flex-col gap-4"
        >
          {shownError === null ? null : (
            <Alert variant="danger" role="alert">
              {shownError}
            </Alert>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="create-vedouci-first-name">{t('personal.firstName')}</FieldLabel>
              <Input
                id="create-vedouci-first-name"
                value={firstName}
                onChange={(event) => setFirstName(event.target.value)}
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="create-vedouci-last-name">{t('personal.lastName')}</FieldLabel>
              <Input
                id="create-vedouci-last-name"
                value={lastName}
                onChange={(event) => setLastName(event.target.value)}
                required
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="create-vedouci-role">{t('personal.role')}</FieldLabel>
              <Input
                id="create-vedouci-role"
                value={role}
                onChange={(event) => setRole(event.target.value)}
                placeholder={t('personal.rolePlaceholder')}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="create-vedouci-birth-date">{t('personal.birthDate')}</FieldLabel>
              <DatePicker
                id="create-vedouci-birth-date"
                value={birthDate}
                onChange={setBirthDate}
                min="1920-01-01"
                yearSelect
                clearable
              />
            </Field>
          </div>

          <Field>
            <FieldLabel htmlFor="create-vedouci-birth-number">{t('personal.birthNumber')}</FieldLabel>
            <Input
              id="create-vedouci-birth-number"
              value={birthNumber}
              onChange={(event) => setBirthNumber(event.target.value)}
              placeholder={t('personal.birthNumberPlaceholder')}
            />
            <FieldDescription>{t('personal.birthNumberHint')}</FieldDescription>
          </Field>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="create-vedouci-email">{t('personal.email')}</FieldLabel>
              <Input
                id="create-vedouci-email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="create-vedouci-phone">{t('personal.phone')}</FieldLabel>
              <Input
                id="create-vedouci-phone"
                type="tel"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="create-vedouci-address">{t('personal.address')}</FieldLabel>
              <Input id="create-vedouci-address" value={address} onChange={(event) => setAddress(event.target.value)} />
            </Field>
            <Field>
              <FieldLabel htmlFor="create-vedouci-bank-account">{t('personal.bankAccount')}</FieldLabel>
              <Input
                id="create-vedouci-bank-account"
                value={bankAccount}
                onChange={(event) => setBankAccount(event.target.value)}
              />
            </Field>
          </div>

          {campTurnusy.length > 0 ? (
            <fieldset className="flex flex-col gap-2">
              <legend className="text-sm font-medium text-foreground">{t('createDialog.turnusyLabel')}</legend>
              <div className="flex flex-col gap-2 rounded-2xl border border-border-subtle p-3">
                {campTurnusy.map((turnus) => {
                  const checked = selectedTurnusIds.includes(turnus.id);

                  return (
                    <label key={turnus.id} className="flex min-h-9 cursor-pointer items-center gap-2.5 text-sm">
                      <Checkbox checked={checked} onCheckedChange={(next) => toggleTurnus(turnus.id, next)} />
                      <span className="font-medium text-foreground">{turnus.name}</span>
                      <span className="text-xs text-muted-foreground">
                        {t('turnusy.dates', {
                          start: czechDate(turnus.startDate),
                          end: czechDate(turnus.endDate),
                        })}
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ) : null}

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={isPending}>
              {t('createDialog.cancel')}
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? t('createDialog.submitting') : t('createDialog.submit')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
