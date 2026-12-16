import { describe, expect, it } from 'vitest';

import { priceRegistration } from '../registration-price/registration-price.ts';
import { confirmationSharesOf, type ConfirmationSharesInput } from './participant-share.ts';

const registered = (position: number) => ({ position, status: 'registered' as const });
const cancelled = (position: number) => ({ position, status: 'cancelled' as const });

function sumShares(shares: ReadonlyMap<number, number>): number {
  return [...shares.values()].reduce((sum, amount) => sum + amount, 0);
}

describe('confirmationSharesOf', () => {
  it('returns the full own price for a single Registered Participant', () => {
    const shares = confirmationSharesOf({
      participants: [registered(0)],
      lines: [
        { participant: 0, amount: 6500 },
        { participant: 0, amount: 400 },
      ],
      adjustments: [],
      invoiced: null,
    });

    expect([...shares.entries()]).toEqual([[0, 6900]]);
  });

  it('keeps unequal Paid extras on each sibling while splitting Registration-level discounts evenly', () => {
    const priced = priceRegistration({
      priceList: { basePrice: 6000, earlyBirdPrice: null, earlyBirdLastDay: null, deposit: null, balanceDueDate: null },
      siblingDiscount: { amount: 500, appliesTo: 'from_second_child' },
      participants: [
        { surcharges: [{ label: 'Autobus', amount: 800 }] },
        { surcharges: [{ label: 'Tričko', amount: 300 }] },
      ],
      discountCode: { code: 'LETO10', kind: 'percentage', value: 10 },
      paymentChoice: 'full',
      submittedAt: new Date('2027-04-01T10:00:00Z'),
    });

    // Child 0 own: 6000 + 800 = 6800; Child 1 own: 6000 + 300 - 500 = 5800; percentage code: -1200 (split -600 / -600)
    const shares = confirmationSharesOf({
      participants: [registered(0), registered(1)],
      lines: priced.lines,
      adjustments: [],
      invoiced: null,
    });

    expect(shares.get(0)).toBe(6200);
    expect(shares.get(1)).toBe(5200);
    expect(sumShares(shares)).toBe(priced.total);
  });

  it('splits odd fixed Discount codes deterministically across three siblings while preserving the sum invariant', () => {
    const shares = confirmationSharesOf({
      participants: [registered(2), registered(0), registered(1)],
      lines: [
        { participant: 0, amount: 5000 },
        { participant: 1, amount: 5000 },
        { participant: 2, amount: 5000 },
        { participant: null, amount: -100 },
      ],
      adjustments: [],
      invoiced: null,
    });

    expect([...shares.entries()]).toEqual([
      [0, 4967],
      [1, 4967],
      [2, 4966],
    ]);
    expect(sumShares(shares)).toBe(14_900);
  });

  it('splits positive and negative Price adjustments evenly across Registered Participants', () => {
    const shares = confirmationSharesOf({
      participants: [registered(0), registered(1)],
      lines: [
        { participant: 0, amount: 6000 },
        { participant: 1, amount: 6500 },
      ],
      adjustments: [{ amount: -501 }, { amount: 200 }],
      invoiced: null,
    });

    // sharedDelta = -301 -> split -150 and -151
    expect(shares.get(0)).toBe(5850);
    expect(shares.get(1)).toBe(6349);
    expect(sumShares(shares)).toBe(6000 + 6500 - 501 + 200);
  });

  it('subtracts a partial Invoice request evenly across Registered Participants', () => {
    const shares = confirmationSharesOf({
      participants: [registered(0), registered(1)],
      lines: [
        { participant: 0, amount: 6000 },
        { participant: 1, amount: 7000 },
      ],
      adjustments: [],
      invoiced: 5000,
    });

    expect(shares.get(0)).toBe(3500);
    expect(shares.get(1)).toBe(4500);
    expect(sumShares(shares)).toBe(8000);
  });

  it('returns 0 Kč for every Registered Participant when 100% (or more) is invoiced to a company', () => {
    const fullInvoice = confirmationSharesOf({
      participants: [registered(0), registered(1)],
      lines: [
        { participant: 0, amount: 5000 },
        { participant: 1, amount: 5500 },
      ],
      adjustments: [],
      invoiced: 10_500,
    });

    expect(fullInvoice.get(0)).toBe(0);
    expect(fullInvoice.get(1)).toBe(0);
    expect(sumShares(fullInvoice)).toBe(0);

    const overInvoiced = confirmationSharesOf({
      participants: [registered(0)],
      lines: [{ participant: 0, amount: 5000 }],
      adjustments: [{ amount: -1000 }],
      invoiced: 5000,
    });

    expect(overInvoiced.get(0)).toBe(0);
  });

  it('redistributes a negative per-child remainder to positive siblings so every share is >= 0 and sums to target', () => {
    const shares = confirmationSharesOf({
      participants: [registered(0), registered(1)],
      lines: [
        { participant: 0, amount: 1000 },
        { participant: 1, amount: 5000 },
      ],
      adjustments: [],
      invoiced: 3000,
    });

    // Target total = max(0, 6000 - 3000) = 3000. Raw split would be [-500, 3500] -> clamped/redistributed to [0, 3000].
    expect(shares.get(0)).toBe(0);
    expect(shares.get(1)).toBe(3000);
    expect(sumShares(shares)).toBe(3000);
  });

  it('excludes Cancelled siblings and their own price lines from active Participants confirmation shares', () => {
    const input: ConfirmationSharesInput = {
      participants: [registered(0), cancelled(1), registered(2)],
      lines: [
        { participant: 0, amount: 6000 },
        { participant: 0, amount: 500 },
        { participant: 1, amount: 6000 },
        { participant: 1, amount: 900 },
        { participant: 2, amount: 6000 },
        { participant: null, amount: -600 },
      ],
      adjustments: [{ amount: -400 }],
      invoiced: 2000,
    };

    // Active own lines = (6000 + 500) + 6000 = 12500
    // Shared delta = -600 - 400 - 2000 = -3000 (split -1500 / -1500 across the 2 Registered Participants)
    const shares = confirmationSharesOf(input);

    expect(shares.has(1)).toBe(false);
    expect(shares.get(0)).toBe(5000);
    expect(shares.get(2)).toBe(4500);
    expect(sumShares(shares)).toBe(9500);
  });

  it('returns an empty map when every Participant is Cancelled', () => {
    const shares = confirmationSharesOf({
      participants: [cancelled(0)],
      lines: [{ participant: 0, amount: 6000 }],
      adjustments: [],
      invoiced: null,
    });

    expect(shares.size).toBe(0);
  });
});
