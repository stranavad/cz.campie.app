import { z } from 'zod';

import { DEFAULT_DEPOSIT_DUE_DAYS, turnusBodySchema, type Turnus, type TurnusBody } from '@repo/schema/camps';

export type PaymentMode = 'full' | 'deposit';
export type OpeningMode = 'immediate' | 'scheduled';

const wizardTurnusInputSchema = z.object({
  name: z.string(),
  startDate: z.string(),
  endDate: z.string(),
  place: z.string(),
  capacity: z.string(),
  minAge: z.string(),
  maxAge: z.string(),
  basePrice: z.string(),
  paymentMode: z.enum(['full', 'deposit']),
  deposit: z.string(),
  depositDueDays: z.string(),
  balanceDueDate: z.string(),
  openingMode: z.enum(['immediate', 'scheduled']),
  opensAt: z.string(),
  closesAt: z.string(),
});

export type WizardTurnusFormValues = z.input<typeof wizardTurnusInputSchema>;

const numberOrNull = (value: string) => (value.trim() === '' ? null : Number(value));
const requiredNumber = (value: string) => (value.trim() === '' ? Number.NaN : Number(value));
const textOrNull = (value: string) => (value.trim() === '' ? null : value);
const text = (value: number | string | null) => (value === null ? '' : String(value));

function asBody(values: WizardTurnusFormValues, editing: Turnus | null) {
  const isDeposit = values.paymentMode === 'deposit';
  const isScheduled = values.openingMode === 'scheduled';

  // Preserve advanced fields edited in the full Turnus editor so editing here never wipes them or
  // accidentally reopens a manually closed Turnus.
  return {
    name: values.name,
    startDate: values.startDate,
    endDate: values.endDate,
    place: values.place,
    capacity: requiredNumber(values.capacity),
    minAge: numberOrNull(values.minAge),
    maxAge: numberOrNull(values.maxAge),
    opensAt: isScheduled ? textOrNull(values.opensAt) : null,
    closesAt: isScheduled ? textOrNull(values.closesAt) : (editing?.closesAt ?? null),
    closedManually: editing?.closedManually ?? false,
    websiteUrl: editing?.websiteUrl ?? '',
    basePrice: requiredNumber(values.basePrice),
    earlyBirdPrice: editing?.earlyBirdPrice ?? null,
    earlyBirdLastDay: editing?.earlyBirdLastDay ?? null,
    deposit: isDeposit ? requiredNumber(values.deposit) : null,
    depositDueDays: isDeposit ? requiredNumber(values.depositDueDays) : DEFAULT_DEPOSIT_DUE_DAYS,
    balanceDueDate: textOrNull(values.balanceDueDate),
  };
}

export function wizardTurnusFormSchemaOf(editing: Turnus | null) {
  return wizardTurnusInputSchema.superRefine((values, context) => {
    if (values.paymentMode === 'deposit') {
      const parsedDeposit = requiredNumber(values.deposit);

      if (!Number.isInteger(parsedDeposit) || parsedDeposit <= 0) {
        context.addIssue({ code: 'too_small', minimum: 1, origin: 'number', inclusive: true, path: ['deposit'] });
      }
    }

    for (const issue of turnusBodySchema.safeParse(asBody(values, editing)).error?.issues ?? []) {
      context.addIssue({ code: 'custom', path: issue.path, message: issue.message });
    }
  });
}

export function wizardTurnusBodyOf(values: WizardTurnusFormValues, editing: Turnus | null): TurnusBody {
  return turnusBodySchema.parse(asBody(values, editing));
}

export function wizardTurnusFormValues(turnus: Turnus | null, template: Turnus | null): WizardTurnusFormValues {
  const source = turnus ?? template;
  const hasDeposit = source !== null && source.deposit !== null && source.deposit > 0;
  const isScheduled = turnus !== null && (turnus.opensAt !== null || turnus.closesAt !== null);

  return {
    name: turnus?.name ?? '',
    startDate: turnus?.startDate ?? '',
    endDate: turnus?.endDate ?? '',
    place: source?.place ?? '',
    capacity: text(source?.capacity ?? null),
    minAge: text(source?.minAge ?? null),
    maxAge: text(source?.maxAge ?? null),
    basePrice: text(source?.basePrice ?? null),
    paymentMode: hasDeposit ? 'deposit' : 'full',
    deposit: text(source?.deposit ?? null),
    depositDueDays: text(source?.depositDueDays ?? DEFAULT_DEPOSIT_DUE_DAYS),
    balanceDueDate: source?.balanceDueDate ?? '',
    openingMode: isScheduled ? 'scheduled' : 'immediate',
    opensAt: turnus?.opensAt ?? '',
    closesAt: turnus?.closesAt ?? '',
  };
}
