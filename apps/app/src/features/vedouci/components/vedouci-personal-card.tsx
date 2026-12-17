import { Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { updateVedouciBodySchema, type UpdateVedouciBody, type VedouciDetail } from '@repo/schema/vedouci';

import { DatePicker } from '@/components/date-picker/date-picker';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useUnsavedEntry } from '@/core/unsaved';
import { useDeleteVedouciMutation, useUpdateVedouciMutation } from '@/features/vedouci/api/vedouci.queries';
import { readVedouciErrorCode } from '@/features/vedouci/helpers/vedouci.helper';
import { toast } from '@/lib/toast';

interface VedouciPersonalCardProps {
  organisationId: string;
  vedouci: VedouciDetail;
  canWrite: boolean;
  onDeleted: () => void;
}

export function VedouciPersonalCard({ organisationId, vedouci, canWrite, onDeleted }: VedouciPersonalCardProps) {
  const { t } = useTranslation('vedouci');
  const { t: tCommon } = useTranslation();
  const updateMutation = useUpdateVedouciMutation(organisationId, vedouci.id);
  const deleteMutation = useDeleteVedouciMutation(organisationId);

  const [firstName, setFirstName] = useState(vedouci.firstName);
  const [lastName, setLastName] = useState(vedouci.lastName);
  const [role, setRole] = useState(vedouci.role ?? '');
  const [birthDate, setBirthDate] = useState(vedouci.birthDate ?? '');
  const [birthNumber, setBirthNumber] = useState(vedouci.birthNumber ?? '');
  const [address, setAddress] = useState(vedouci.address ?? '');
  const [email, setEmail] = useState(vedouci.email ?? '');
  const [phone, setPhone] = useState(vedouci.phone ?? '');
  const [bankAccount, setBankAccount] = useState(vedouci.bankAccount ?? '');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const isDirty =
    firstName !== vedouci.firstName ||
    lastName !== vedouci.lastName ||
    role !== (vedouci.role ?? '') ||
    birthDate !== (vedouci.birthDate ?? '') ||
    birthNumber !== (vedouci.birthNumber ?? '') ||
    address !== (vedouci.address ?? '') ||
    email !== (vedouci.email ?? '') ||
    phone !== (vedouci.phone ?? '') ||
    bankAccount !== (vedouci.bankAccount ?? '');

  const handleDiscard = () => {
    setErrorMessage(null);
    setFirstName(vedouci.firstName);
    setLastName(vedouci.lastName);
    setRole(vedouci.role ?? '');
    setBirthDate(vedouci.birthDate ?? '');
    setBirthNumber(vedouci.birthNumber ?? '');
    setAddress(vedouci.address ?? '');
    setEmail(vedouci.email ?? '');
    setPhone(vedouci.phone ?? '');
    setBankAccount(vedouci.bankAccount ?? '');
  };

  const handleSubmit = () => {
    setErrorMessage(null);

    const parsed = updateVedouciBodySchema.safeParse({
      firstName,
      lastName,
      role: role.trim() === '' ? null : role,
      birthDate: birthDate === '' ? null : birthDate,
      birthNumber: birthNumber.trim() === '' ? null : birthNumber,
      address: address.trim() === '' ? null : address,
      email: email.trim() === '' ? null : email,
      phone: phone.trim() === '' ? null : phone,
      bankAccount: bankAccount.trim() === '' ? null : bankAccount,
    });

    if (!parsed.success) {
      const field = parsed.error.issues[0]?.path[0];

      if (field === 'firstName' || field === 'lastName') {
        setErrorMessage(t('personal.nameRequired'));
      } else if (field === 'birthDate') {
        setErrorMessage(t('personal.invalidBirthDate'));
      } else if (field === 'email') {
        setErrorMessage(t('personal.invalidEmail'));
      } else {
        setErrorMessage(t('errors.unexpected'));
      }

      return;
    }

    const body: UpdateVedouciBody = parsed.data;
    updateMutation.mutate(body, {
      onSuccess: () => {
        toast.success(t('personal.saved'), { id: `vedouci-personal-${vedouci.id}` });
      },
      onError: (error) => {
        const code = readVedouciErrorCode(error);
        setErrorMessage(code === null ? t('errors.unexpected') : t(`errors.${code}`));
      },
    });
  };

  useUnsavedEntry({
    id: `vedouci-personal-${vedouci.id}`,
    label: t('personal.title'),
    saveLabel: t('personal.save'),
    isDirty: canWrite && isDirty,
    isSaving: updateMutation.isPending,
    onSave: handleSubmit,
    onDiscard: handleDiscard,
  });

  const handleConfirmDelete = () => {
    setErrorMessage(null);
    deleteMutation.mutate(vedouci.id, {
      onSuccess: () => {
        setDeleteOpen(false);
        onDeleted();
      },
      onError: (error) => {
        setDeleteOpen(false);
        const code = readVedouciErrorCode(error);
        setErrorMessage(code === null ? t('errors.unexpected') : t(`errors.${code}`));
      },
    });
  };

  const fullName = t('fullName', { first: vedouci.firstName, last: vedouci.lastName });

  return (
    <Card className="gap-4">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle>{t('personal.title')}</CardTitle>
          {canWrite && isDirty ? <Badge variant="warning">{tCommon('unsaved.badge')}</Badge> : null}
        </div>
        <CardDescription>{t('personal.description')}</CardDescription>
      </div>

      {errorMessage === null ? null : (
        <Alert variant="danger" role="alert">
          {errorMessage}
        </Alert>
      )}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          handleSubmit();
        }}
        className="flex flex-col gap-4"
      >
        <fieldset disabled={!canWrite} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="vedouci-first-name">{t('personal.firstName')}</FieldLabel>
              <Input
                id="vedouci-first-name"
                value={firstName}
                onChange={(event) => setFirstName(event.target.value)}
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="vedouci-last-name">{t('personal.lastName')}</FieldLabel>
              <Input
                id="vedouci-last-name"
                value={lastName}
                onChange={(event) => setLastName(event.target.value)}
                required
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="vedouci-role">{t('personal.role')}</FieldLabel>
              <Input
                id="vedouci-role"
                value={role}
                onChange={(event) => setRole(event.target.value)}
                placeholder={t('personal.rolePlaceholder')}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="vedouci-birth-date">{t('personal.birthDate')}</FieldLabel>
              <DatePicker
                id="vedouci-birth-date"
                value={birthDate}
                onChange={setBirthDate}
                min="1920-01-01"
                yearSelect
                clearable
                disabled={!canWrite}
              />
            </Field>
          </div>

          <Field>
            <FieldLabel htmlFor="vedouci-birth-number">{t('personal.birthNumber')}</FieldLabel>
            <Input
              id="vedouci-birth-number"
              value={birthNumber}
              onChange={(event) => setBirthNumber(event.target.value)}
              placeholder={t('personal.birthNumberPlaceholder')}
            />
            <FieldDescription>{t('personal.birthNumberHint')}</FieldDescription>
          </Field>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="vedouci-email">{t('personal.email')}</FieldLabel>
              <Input id="vedouci-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
            </Field>
            <Field>
              <FieldLabel htmlFor="vedouci-phone">{t('personal.phone')}</FieldLabel>
              <Input id="vedouci-phone" type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} />
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="vedouci-address">{t('personal.address')}</FieldLabel>
              <Input id="vedouci-address" value={address} onChange={(event) => setAddress(event.target.value)} />
            </Field>
            <Field>
              <FieldLabel htmlFor="vedouci-bank-account">{t('personal.bankAccount')}</FieldLabel>
              <Input
                id="vedouci-bank-account"
                value={bankAccount}
                onChange={(event) => setBankAccount(event.target.value)}
              />
            </Field>
          </div>
        </fieldset>

        {canWrite ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-4">
            <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
            <Button
              type="button"
              variant="destructive"
              onClick={() => setDeleteOpen(true)}
              disabled={deleteMutation.isPending}
            >
              <Trash2Icon aria-hidden="true" className="size-4" />
              {t('personal.delete')}
            </Button>
          </div>
        ) : null}
      </form>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent>
          <div className="flex flex-col gap-1">
            <DialogTitle>{t('personal.deleteDialogTitle')}</DialogTitle>
            <DialogDescription>{t('personal.deleteDialogDescription', { name: fullName })}</DialogDescription>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteOpen(false)}
              disabled={deleteMutation.isPending}
            >
              {t('personal.cancel')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleConfirmDelete}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? t('personal.deleting') : t('personal.confirmDelete')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
