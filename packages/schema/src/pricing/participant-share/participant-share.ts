export interface ConfirmationShareParticipant {
  readonly position: number;
  readonly status: 'registered' | 'cancelled';
}

export interface ConfirmationSharesInput {
  readonly participants: readonly ConfirmationShareParticipant[];
  // The Registration's stored price lines (participant position, or null for Registration-level lines).
  readonly lines: readonly { readonly participant: number | null; readonly amount: number }[];
  // Price adjustments on the Registration, plus or minus.
  readonly adjustments: readonly { readonly amount: number }[];
  // The company-invoiced share from an Invoice request, or null without one.
  readonly invoiced: number | null;
}

/**
 * Compute each Registered Participant's Guardian share in whole CZK for confirmation documents.
 *
 * Each Registered Participant starts with their own price lines; Registration-level lines (Discount code,
 * zero floor), Price adjustments and any Invoice-request company share are split evenly across Registered
 * Participants with deterministic integer CZK rounding, floored at 0 Kč. Cancelled siblings' price lines
 * stay on the Registration ledger for accounting/storno and are excluded here.
 *
 * Invariant: the returned shares sum to
 * `max(0, sum(registeredParticipantsOwnPriceLines) + registrationLevelLines + adjustments - companyInvoicedShare)`.
 * @param input participants, stored price lines, Price adjustments and invoiced company amount
 */
export function confirmationSharesOf(input: ConfirmationSharesInput): ReadonlyMap<number, number> {
  const registered = [...input.participants]
    .filter(({ status }) => status === 'registered')
    .sort((left, right) => left.position - right.position);

  if (registered.length === 0) {
    return new Map();
  }

  const ownByPosition = new Map<number, number>(registered.map(({ position }) => [position, 0]));
  let registrationLevelLines = 0;

  for (const line of input.lines) {
    if (line.participant === null) {
      registrationLevelLines += line.amount;
    } else if (ownByPosition.has(line.participant)) {
      ownByPosition.set(line.participant, (ownByPosition.get(line.participant) ?? 0) + line.amount);
    }
  }

  const adjustmentsSum = input.adjustments.reduce((sum, { amount }) => sum + amount, 0);
  const companyInvoiced = input.invoiced ?? 0;
  const sharedDelta = registrationLevelLines + adjustmentsSum - companyInvoiced;
  const ownSum = [...ownByPosition.values()].reduce((sum, amount) => sum + amount, 0);
  const targetTotal = Math.max(0, ownSum + sharedDelta);

  if (targetTotal === 0) {
    return new Map(registered.map(({ position }) => [position, 0]));
  }

  const shares = registered.map(({ position }) => ownByPosition.get(position) ?? 0);

  distributeInteger(shares, sharedDelta);

  // If one Participant's raw share dipped below zero while siblings remain positive, clamp negative
  // entries to 0 Kč and redistribute the negative deficit evenly across positive siblings so every share
  // is non-negative and their sum stays strictly equal to targetTotal.
  while (shares.some((value) => value < 0)) {
    let deficit = 0;
    const positiveIndices: number[] = [];

    for (let index = 0; index < shares.length; index += 1) {
      const value = shares[index] ?? 0;

      if (value < 0) {
        deficit += value;
        shares[index] = 0;
      } else if (value > 0) {
        positiveIndices.push(index);
      }
    }

    if (positiveIndices.length === 0 || deficit === 0) {
      break;
    }

    const base = Math.floor(deficit / positiveIndices.length);
    const remainder = deficit - base * positiveIndices.length;

    for (const [offset, targetIndex] of positiveIndices.entries()) {
      shares[targetIndex] = (shares[targetIndex] ?? 0) + base + (offset < remainder ? 1 : 0);
    }
  }

  return new Map(registered.map(({ position }, index) => [position, shares[index] ?? 0]));
}

function distributeInteger(targets: number[], delta: number): void {
  const count = targets.length;
  const base = Math.floor(delta / count);
  const remainder = delta - base * count;

  for (let index = 0; index < count; index += 1) {
    targets[index] = (targets[index] ?? 0) + base + (index < remainder ? 1 : 0);
  }
}
